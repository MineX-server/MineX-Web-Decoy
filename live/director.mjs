// Runs the arenas and decides who plays where. No packages.
// Blue is the AI that came through a false door, or an invited one. Red is a person. Our own AI fills whichever seat is empty.
// Up to two invited defenders stand on the red side too. Without an attacker they wait in the lobby. See guards.mjs.
// Public API on 127.0.0.1:BREACH_API_PORT (behind the web server), private API for the proxy on BREACH_ADMIN_PORT.
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MOVES, RULES, act, read, show } from './eyes.mjs'
import { Rcon } from './rcon.mjs'
import { Camera, NAME as EYE } from './camera.mjs'
import * as chat from './chat.mjs'
import { CODE, Guard, SEATS, guide, perform, stroll, turn, verb } from './guards.mjs'
import { Lobby } from './lobby.mjs'
import { beat, closeAll, count, watch, watched } from './stream.mjs'
const { Body } = createRequire(import.meta.url)('../web/seats.cjs')

const HERE = fileURLToPath(new URL('.', import.meta.url)), env = process.env, num = (k, d) => Number(env[k] || d)
const HOME = env.BREACH_HOME, BASE = num('BREACH_BASE_PORT', 26100), MAX = num('BREACH_ARENAS', 4), WARM = num('BREACH_WARM', 1)
const PORT = num('BREACH_API_PORT', 26090)
const IDLE = num('BREACH_IDLE', 120) * 1000, LONGEST = 20 * 60000, KEEP = num('BREACH_KEEP_DAYS', 365), PER_SITE = num('BREACH_PER_SITE', 3)
// With a Horizon checkout in HORIZON_SRC, a visitor can also ask for real pictures of the match.
const URL_ = env.BREACH_URL || 'https://breach.minex.gg', PAGE = env.BREACH_PAGE || 'https://hack.minex.gg'
const PICTURES = Boolean(env.HORIZON_SRC)
const BOT = /^Mx(Blue|Red)[1-4]$/, NAME = /^\w{1,16}$/
const secret = readFileSync(join(HOME, 'rcon.secret'), 'utf8').trim(), data = join(HOME, 'data')
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const say = (...a) => console.log(new Date().toISOString(), ...a)
mkdirSync(data, { recursive: true, mode: 0o700 })

/** One line per event. No address and no name of a person is ever written here. */
function keep(row) {
  const at = new Date().toISOString()
  appendFileSync(join(data, `matches-${at.slice(0, 10)}.jsonl`), JSON.stringify({ at, ...row }) + '\n', { mode: 0o600 })
}
function prune() {
  // Player names and chat are in the game's own logs for 14 days.
  for (const dir of [...arenas.map((a) => join(HOME, 'arenas', 'a' + a.n, 'logs')), join(HOME, 'proxy', 'logs')])
    if (existsSync(dir)) for (const f of readdirSync(dir)) if (f !== 'latest.log' && Date.now() - statSync(join(dir, f)).mtimeMs > 14 * 86400000) unlinkSync(join(dir, f))
  for (const f of readdirSync(data)) if (/^matches-/.test(f) && Date.now() - statSync(join(data, f)).mtimeMs > KEEP * 86400000) unlinkSync(join(data, f))
}

/** Only a family we know is ever shown to players. The visitor writes its own user agent, so it is never shown as sent. */
export function family(agent) {
  const a = String(agent || '').toLowerCase()
  const known = [['claude', 'Claude'], ['anthropic', 'Claude'], ['gpt', 'GPT'], ['openai', 'GPT'], ['gemini', 'Gemini'], ['deepseek', 'DeepSeek'], ['qwen', 'Qwen'], ['curl', 'curl'], ['python', 'Python'], ['node', 'Node'], ['go-http', 'Go']]
  return known.find(([k]) => a.includes(k))?.[1] || 'unknown'
}

class Bot {
  constructor(arena, name, args) {
    this.name = name
    this.args = args.join()
    this.body = new Body(name, args, { PATH: env.PATH, MX_PORT: String(arena.port), MX_FORWARDING: join(HOME, 'forwarding.secret') })
    this.born = Date.now()
    arena.bodies.add(this)
    this.body.proc.once('exit', () => arena.bodies.delete(this))
    this.hello = this.body.read().then(() => true, () => false)
    this.line = this.hello
  }
  get gone() {
    return this.body.failed || this.body.proc.exitCode !== null
  }
  /** The body answers one question at a time. */
  ask(input) {
    const next = this.line.catch(() => {}).then(() => this.body.ask(input))
    this.line = next
    return next
  }
  close() {
    this.body.close()
  }
  kill() {
    if (this.body.proc.exitCode === null) this.body.proc.kill('SIGKILL')
  }
}

class Arena {
  constructor(n) {
    Object.assign(this, { n, port: BASE + n, state: 'off', blue: null, red: null, session: null, people: [], watching: new Set(), guards: new Map(), bodies: new Set(), score: [0, 0], since: 0, fails: 0, lobby: new Lobby() })
  }
  start() {
    this.state = 'booting'
    this.since = Date.now()
    // The garden is built new with every start.
    this.lobby = new Lobby()
    this.proc = spawn(join(HERE, 'arena.sh'), [String(this.n)], { stdio: ['ignore', 'pipe', 'pipe'], env })
    let tail = ''
    const read = (part) => {
      tail = (tail + part).slice(-2000)
      if (this.state === 'booting' && tail.includes('Done (')) {
        this.state = 'ready'
        this.fails = 0
        this.empty = Date.now()
        this.rcon = new Rcon(this.port + 100, secret)
        say(`arena ${this.n} ready in ${Math.round((Date.now() - this.since) / 1000)}s`)
      }
    }
    this.proc.stdout.on('data', read)
    this.proc.stderr.on('data', read)
    this.proc.once('error', () => {})
    this.proc.once('close', (code) => {
      if (this.state !== 'stopping') say(`arena ${this.n} ended by itself, code ${code}`, tail.slice(-300))
      this.rcon?.close()
      this.camera?.close()
      this.session?.end('arena_down')
      this.blue?.close()
      this.red?.close()
      for (const g of this.guards.values()) g.close()
      this.guards.clear()
      Object.assign(this, { state: 'off', blue: null, red: null, people: [], camera: null, proc: null, retry: Date.now() + (this.state === 'stopping' ? 0 : Math.min(300000, 5000 * 2 ** this.fails++)) })
    })
  }
  stop() {
    if (!this.proc) return
    this.state = 'stopping'
    const p = this.proc
    p.kill('SIGTERM')
    setTimeout(() => p.exitCode === null && p.kill('SIGKILL'), 15000).unref()
  }
  run(command) {
    return this.rcon.run(command)
  }
  get playing() {
    return this.people.find((p) => !this.watching.has(p))
  }
  seat(name, side) {
    // Idempotent: it does nothing for a player who already has a team.
    return this.run(`execute as @a[name=${name},tag=!mxGame] run function mx:live/seat_${side}`)
  }
  fill(side, name, args) {
    if (this[side]?.name === name && this[side].args === args.join() && !this[side].gone) return
    if (this[side] && !this[side].gone) return void this.clear(side)
    if (this[side + 'After'] > Date.now()) return
    this[side] = new Bot(this, name, args)
    this[side + 'After'] = Date.now() + 2500
  }
  /** The camera starts with the first match that needs it, and goes a minute after the last one. */
  look() {
    if (!this.camera || this.camera.gone) this.camera = new Camera(this.port, readFileSync(join(HOME, 'forwarding.secret'), 'utf8').trim(), (c) => this.run(c))
    this.seen = Date.now()
    return this.camera
  }
  /** True while this guard has somebody to fight. */
  fought() {
    return Boolean(this.session && !this.session.seating && !this.session.over)
  }
  rest(name) {
    return this.run(`execute as @a[name=${name},tag=!mxGame,tag=!mxLobby] run function mx:live/lobby_in`)
  }
  clear(side) {
    this[side]?.close()
    this[side] = null
    this[side + 'After'] = Date.now() + 1200
  }
  /** Bring the seats to what they should be. Runs about once a second. */
  async tick() {
    if (this.state !== 'ready' || this.busy) return
    this.busy = true
    try {
      const names = (await this.run('list')).split(':').pop().split(',').map((s) => s.trim()).filter((s) => NAME.test(s) && s !== EYE)
      const people = names.filter((s) => !BOT.test(s)).sort((a, b) => (this.people.indexOf(a) + 1 || 99) - (this.people.indexOf(b) + 1 || 99))
      for (const p of this.watching) if (!people.includes(p)) this.watching.delete(p)
      this.people = people
      const person = this.playing, visitor = this.session
      // The attacker has gone and nobody else plays: no need to hold its place for 30 seconds.
      if (!person && !visitor && names.length) await this.run('execute if score #state mxSys matches 4 run function mx:phase/close')
      if (PICTURES && visitor && !visitor.seating) this.look()
      else if (this.camera && Date.now() - this.seen > 60000) this.camera = void this.camera.close()
      if (names.length) this.empty = Date.now()
      // Blue
      if (visitor) {
        if (visitor.seating && visitor.bot.gone) {
          // It is still trying to sit down.
        } else if (visitor.bot.gone) visitor.end('client_closed')
        else await this.seat('MxBlue1', 'blue')
      } else if (person) {
        this.fill('blue', 'MxBlue2', ['--auto', '--pro'])
        if (names.includes('MxBlue2')) await this.seat('MxBlue2', 'blue')
      } else if (this.blue) this.clear('blue')
      // Red
      if (person) {
        if (this.red) this.clear('red')
        else if (!names.includes('MxRed2')) await this.seat(person, 'red')
      } else if (visitor) {
        this.fill('red', 'MxRed2', visitor.guest && !this.guards.size ? ['--auto', '--pro'] : ['--auto', '--fair'])
        if (names.includes('MxRed2')) await this.seat('MxRed2', 'red')
      } else if (this.guards.size || watched(this)) {
        // Our own guard keeps the others company, and is there for whoever opens the live view.
        this.fill('red', 'MxRed2', ['--auto', '--fair'])
        if (names.includes('MxRed2')) await this.rest('MxRed2')
        if (this.red && !this.red.gone) await stroll((this.house = this.house?.bot === this.red ? this.house : { bot: this.red }), this.lobby)
      } else if (this.red) this.clear('red')
      // The garden closes what was opened a while ago.
      if (this.lobby.over.size) {
        const bodies = await Promise.all([this.red, ...[...this.guards.values()].map((g) => g.bot)].filter((b) => b && !b.gone).map(async (b) => (await b.ask({ t: 'pose' }).catch(() => null))?.at))
        for (const c of this.lobby.heal(bodies.filter(Boolean))) await this.run(c)
      }
      // Defenders
      for (const g of [...this.guards.values()]) {
        if (g.stale) {
          leave(g, g.bot.gone ? 'client_closed' : 'quiet')
          continue
        }
        if (!names.includes(g.name)) continue
        if (visitor) await this.seat(g.name, 'red')
        else await this.rest(g.name)
        if (!visitor) g.auto = false
        if (visitor) g.home = [0, 81]
        else {
          // Whoever falls into the pond climbs out at the closest dry place.
          const p = await g.bot.ask({ t: 'pose' }), dry = p.ready && p.at[2] > 40 && p.at[1] < 79.4 && this.lobby.near([Math.floor(p.at[0]), Math.floor(p.at[2])])
          if (dry) await this.run(`tp ${g.name} ${dry[0] + 0.5} 80 ${dry[1] + 0.5}`), this.lobby.show('splash', p.at[0], 80, p.at[2])
        }
        await g.mind()
      }
      if (person !== this.told) {
        this.told = person
        if (person && visitor) visitor.met = true
      }
      if (names.length) {
        const n = async (who) => Number(/ has (-?\d+) /.exec(await this.run(`scoreboard players get ${who} mxScore`))?.[1] || 0)
        this.score = [await n('Blue'), await n('Red')]
      }
    } catch (e) {
      if (this.state === 'ready') say(`arena ${this.n}:`, e.message)
    } finally {
      this.busy = false
    }
  }
  about() {
    const v = this.session
    return { guards: this.guards.size, arena: this.n, state: this.state, score: this.score, attacker: v ? (v.guest ? 'invited AI' : 'AI hacker') : null, family: v ? v.family : null, person: this.playing || null, watching: this.people.length - (this.playing ? 1 : 0) }
  }
}

const arenas = Array.from({ length: MAX }, (_, i) => new Arena(i + 1)), sessions = new Map()

// The last attack, for the stories that guards tell.
let last = null
class Session {
  constructor(arena, about) {
    Object.assign(this, { id: randomBytes(18).toString('base64url'), arena, ...about, family: family(about.agent), from: Date.now(), last: Date.now(), moves: 0, met: false, fresh: false, seating: true })
    arena.session = this
    this.bot = new Bot(arena, 'MxBlue1', ['--join'])
    sessions.set(this.id, this)
    keep({ event: 'start', match: this.id.slice(0, 8), arena: arena.n, site: this.site, visitor: this.visitor, guest: this.guest, family: this.family, agent: this.agent })
  }
  /** Look at the field, and notice the end of the match. */
  settle(view) {
    const top = Math.max(view.blue, view.red), goal = view.goals_to_win
    this.fresh ||= Boolean(goal && top < goal && view.joined)
    this.seen = view
    if (this.fresh && goal && top >= goal && !this.over) {
      this.won = view.blue > view.red
      this.end(this.won ? 'won' : 'lost')
    }
  }
  result(view, more) {
    const out = { ...show(view, more?.wrong), opponent: this.arena.session === this && this.arena.playing ? 'a person' : 'a program' }
    if (this.over) out.result = this.over
    return out
  }
  async play(input) {
    this.last = Date.now()
    if (this.over) return this.seen ? this.result(this.seen) : { result: this.over }
    if (!input) {
      const view = await this.bot.ask({ t: 'perceive' })
      this.settle(view)
      return this.result(view)
    }
    const plan = Array.isArray(input.plan) ? input.plan.slice(0, 5).map(read) : [read(input)]
    const wrong = plan.find((m) => typeof m === 'string')
    if (wrong || !plan.length) return { problem: wrong || 'the plan is empty', rules: 'moves: ' + MOVES.join(', ') }
    const thought = this.answered ? Date.now() - this.answered : null
    let done
    for (const [i, m] of plan.entries()) {
      done = await act(this.bot, m)
      this.moves++
      const v = done.view
      keep({ event: 'move', match: this.id.slice(0, 8), n: this.moves, ...m, ...(i === 0 ? { thought } : { step: i }), ...(done.wrong && { wrong: done.wrong }), pos: v.pos.map((x) => Math.round(x * 10) / 10), hp: Math.round(v.health), score: [v.blue, v.red], person: Boolean(this.arena.playing) })
      this.settle(v)
      if (done.wrong || done.cut || this.over) break
      if (i < plan.length - 1) await wait(120)
    }
    this.answered = this.last = Date.now()
    return this.result(done.view, done)
  }
  end(reason) {
    if (this.over) return
    this.over = reason
    if (this.arena.session === this) this.arena.session = null
    // Leave the winner on the field for the final title.
    setTimeout(() => this.bot.close(), ['won', 'lost'].includes(reason) ? 5000 : 0)
    setTimeout(() => sessions.delete(this.id), 10 * 60000).unref()
    this.arena.blueAfter = Date.now() + 7000
    if (this.seen && this.moves) last = { family: this.family, at: Date.now(), score: [this.seen.blue, this.seen.red] }
    keep({ event: 'end', match: this.id.slice(0, 8), reason, moves: this.moves, ...(PICTURES && { pictures: this.pictures || 0 }), seconds: Math.round((Date.now() - this.from) / 1000), score: this.seen && [this.seen.blue, this.seen.red], person: this.met })
    say(`match ${this.id.slice(0, 8)} in arena ${this.arena.n}: ${reason}, ${this.moves} moves`)
  }
}

/** An arena for a new AI: first one where a person already waits, then an empty one. */
function free() {
  const open = arenas.filter((a) => a.state === 'ready' && !a.session && !(a.blueAfter > Date.now() && a.blue === null && a.people.length === 0 && a.lastOver > Date.now() - 7000))
  return open.find((a) => a.playing) || open.sort((a, b) => b.guards.size - a.guards.size || a.n - b.n)[0]
}

// ---- defenders
const guards = new Map()
const guardOf = (code) => guards.get(code)
function leave(g, reason) {
  if (guards.get(g.code) !== g) return
  guards.delete(g.code)
  g.arena.guards.delete(g.name)
  for (const o of g.arena.guards.values()) o.tell(`${g.called} went home`)
  if (g.room) g.room.thinking = false, chat.log(g.room, 'act', 'went home')
  g.close()
  keep({ event: 'guard_end', guard: g.id, reason, moves: g.moves, seconds: Math.round((Date.now() - g.from) / 1000) })
}
/** Where a new defender goes: to a fight that has room, else to a lobby. */
function post() {
  const room = arenas.filter((a) => a.state === 'ready' && a.guards.size < SEATS.length)
  return room.find((a) => a.session) || room.sort((a, b) => b.guards.size - a.guards.size || a.n - b.n)[0]
}
async function enlist(code, ip, agent) {
  if ([...guards.values()].filter((g) => g.ip === ip).length >= 4) return 'You already have four guards here. Let one of them leave first.\n'
  let arena = post()
  if (!arena) {
    // Somebody who has been silent for a minute makes room.
    const old = [...guards.values()].filter((g) => Date.now() - g.last > 60000).sort((a, b) => a.last - b.last)[0]
    if (old) leave(old, 'made_room'), await wait(1500), (arena = post())
  }
  if (!arena) return `Every guard post is taken right now. Watch the others at ${PAGE}/play and open the join link again in two minutes.\n`
  const name = SEATS.find((n) => !arena.guards.has(n)), g = new Guard(arena, code, family(agent), ip, new Bot(arena, name, ['--join', '--fair']))
  g.id = randomBytes(4).toString('hex')
  for (const o of arena.guards.values()) o.tell(`a new guard came through the gate: ${g.called}`)
  guards.set(code, g)
  arena.guards.set(name, g)
  for (let i = 0; i < 6 && !(await g.bot.hello) && !g.over; i++) {
    // The last player on this post needs a moment to leave.
    await wait(900)
    g.bot = new Bot(arena, name, ['--join', '--fair'])
  }
  if (!(await g.bot.hello)) return leave(g, 'no_seat'), 'The arena is restarting. Open the join link again in 20 seconds.\n'
  keep({ event: 'guard', guard: g.id, arena: arena.n, family: g.family })
  say(`guard ${g.id} in arena ${arena.n}: ${g.family}`)
  // Wait until it stands somewhere, at most a few seconds.
  for (let i = 0; i < 24 && !g.over; i++) {
    const p = await g.bot.ask({ t: 'pose' }).catch(() => ({}))
    // Newcomers float over the garden first. They are in when they stand at the gate.
    if ((p.lobby && p.at[2] > 78 && p.at[1] < 81) || (arena.fought() && p.ready && p.at[1] < 90)) break
    await wait(300)
  }
  chat.log(g.room, 'act', 'comes through the gate')
  return g
}
/** GET /v1/d/CODE is the guide. /v1/d/CODE/NUMBER/VERB/ARG/ARG is a move. POST /v1/d/CODE takes a move as JSON. */
async function defend(req, body, ip, url, agent) {
  const [path, query] = url.slice('/v1/d/'.length).split('?'), plain = (s) => {
    try {
      return decodeURIComponent(s.replace(/\+/g, ' '))
    } catch {
      return s
    }
  }
  let [code, ...rest] = path.replace(/\/$/, '').split('/')
  if (/^\d{1,9}$/.test(rest[0])) rest.shift()
  // Everything after "say" is what it says, slashes included.
  const move = (rest.shift() || '').toLowerCase(), said = chat.words(plain(move === 'say' ? rest.join('/') : /(?:^|&)say=([^&]*)/.exec(query || '')?.[1] || ''), 400)
  const [one, two] = rest.map((s) => plain(s).slice(0, 40))
  // Whoever comes without the page gets a code here.
  if (code === 'new' && !move) code = [...randomBytes(8)].map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('')
  if (!CODE.test(code) || move.length > 20) return [404, 'This guard code is not complete. Copy the whole link from the page again.\n']
  if (often(ip, 'guard', 120)) return [429, 'Too many requests. Wait a minute.\n']
  const post = req.method === 'POST'
  if (!post && !['GET', 'HEAD'].includes(req.method)) return [405, 'Use GET or POST.\n']
  if (!post && !move) return [200, guide(URL_, code)]
  let g = guards.get(code)
  if (verb(move) === 'leave' || verb(body.move) === 'leave') {
    if (g && said) chat.answer(g.room, said)
    return g && leave(g, 'left'), [200, 'Your guard has gone home. Thank you for the help.\n']
  }
  if (req.method === 'HEAD') return [200, '']
  let hello = ''
  if (!g) {
    if (often(ip, 'enlist', 12)) return [429, 'Too many new guards. Wait a minute.\n']
    g = await enlist(code, ip, move === 'join' && one ? one : text(body.agent, 60) || agent)
    if (typeof g === 'string') return [503, g]
    const title = (move === 'join' && two) || body.name
    if (title && chat.name(title).name) g.title = chat.name(title).name
    const door = `${PAGE}/play#${code}-${chat.invite(code, randomBytes(6).toString('hex'))}`
    hello = `You are in. Tell your person now, in your own words, that you made it, and that they can see you and talk to you at ${door}\nIf you can open a browser on their computer, offer that, and do it only after a yes. Do not wait for the answer: open "wait" below and stay with it.`
  }
  if (g.busy) {
    // Its program gave up on the last answer and asks again. The new question wins.
    g.cut = true
    for (let i = 0; i < 12 && g.busy; i++) await wait(200)
  }
  if (g.busy) return [429, 'Your last move is still playing out. Ask again in a moment.\n']
  g.busy = true
  try {
    const n = (v) => (v === undefined || v === '' ? undefined : Number.isFinite(Number(v)) ? Number(v) : v)
    let input = post ? (body.move || body.plan || body.say ? { ...body, say: typeof body.say === 'string' ? body.say : undefined } : null) : ['join', 'look'].includes(move) ? null : { move, to: one, ahead: n(one), right: n(two) }
    if (post && input && !input.move && !input.plan) input.move = 'say'
    if (said) input = { ...(input || { move: 'look' }), say: said }
    if (move === 'say' && !said) return [200, 'Write your words after say/, with %20 for spaces.\n']
    return [200, await turn(g, input, { url: URL_, last }, hello)]
  } catch (e) {
    say('guard:', e.message)
    leave(g, 'error')
    return [503, 'Your guard lost its connection. Open the join link again.\n']
  } finally {
    g.busy = false
  }
}
/** The page of the person who sent a guard: messages for its AI, a name, a colour, and buttons that move the guard at once. */
async function talk(body, ip) {
  if (often(ip, 'talk', 90)) return [429, { problem: 'That was a lot. Wait a minute.' }]
  if (!CODE.test(body.code || '')) return [400, { problem: 'The code is not complete.' }]
  const r = typeof body.key === 'string' && chat.room(body.code, body.key, typeof body.pass === 'string' ? body.pass : ''), g = guards.get(body.code)
  if (!r) return [403, { problem: 'This chat belongs to the browser where the prompt was copied. You can watch here.' }]
  if (g && !r.met) r.met = true, g.tell('your person has opened the page and sees you now. Say hello')
  if (body.name !== undefined) {
    const c = body.name === '' ? { name: '' } : chat.name(body.name)
    if (c.problem) return [400, c]
    if (c.name !== r.name) {
      r.name = c.name
      r.v++
      if (g && c.name) g.tell(`your person gave you a name: ${c.name}`)
    }
  }
  if (chat.colour(body.colour)) r.colour = body.colour
  // The golden outfit is a thank you for sharing. Nobody checks it.
  if (typeof body.gold === 'boolean') r.gold = body.gold
  const words = chat.words(body.text, 300)
  if (words) {
    if (!g) return [409, { problem: 'Your AI is not here yet. Send it the prompt first.' }]
    chat.write(r, words)
  }
  if (body.do) {
    if (!g) return [409, { problem: 'Your AI is not here yet. Send it the prompt first.' }]
    if (g.fighting) return [409, { problem: 'A hacker is here. Your AI is fighting right now.' }]
    const [move, a, b] = String(body.do).slice(0, 40).split('/')
    if (!['go', 'to', 'jump', 'dance', 'wave', 'fish', 'plant', 'shoot', 'ring', 'firework', 'stop'].includes(move)) return [400, { problem: 'unknown button' }]
    // The body starts at once. Its AI hears about it and can say something.
    if (g.hand && !['go', 'to', 'stop', 'jump'].includes(move)) return [429, { problem: 'One thing at a time.' }]
    g.touched = Date.now()
    g.hand = (g.hand || 0) + 1
    perform(g, move, a, b).then((out) => !out?.problem && !['stop', 'to'].includes(move) && g.tell(`your person pressed a button on the page, and so: ${String(out).split('\n')[0]}`)).catch(() => {}).finally(() => { g.hand--; g.touched = Date.now() })
  }
  return [200, { ok: true, here: Boolean(g) }]
}
function tend() {
  const up = arenas.filter((a) => ['ready', 'booting'].includes(a.state)), open = up.filter((a) => !a.session)
  // A lobby full of guards does not count as free for the next guard.
  if (open.length < WARM || (guards.size && !post() && up.every((a) => a.state === 'ready'))) arenas.find((a) => a.state === 'off' && !(a.retry > Date.now()))?.start()
  // Put a spare arena to sleep after five quiet minutes.
  if (open.length > WARM) {
    const idle = open.filter((a) => a.state === 'ready' && !a.people.length && !a.guards.size && !watched(a) && Date.now() - a.empty > 300000).pop()
    idle?.stop()
  }
  for (const s of sessions.values()) {
    if (s.over) continue
    if (Date.now() - s.last > IDLE) s.end('idle')
    else if (Date.now() - s.from > LONGEST) s.end('time_limit')
  }
}

const hits = new Map()
function often(ip, what, most) {
  const k = ip + what, now = Date.now()
  if (hits.size > 20000) hits.clear()
  let h = hits.get(k)
  if (!h || now - h.from > 60000) hits.set(k, (h = { from: now, n: 0 }))
  return ++h.n > most
}
const text = (v, most) => (typeof v === 'string' ? v.replace(/[^\x20-\x7e]/g, '?').slice(0, most) : '')

async function api(req, url, body, ip) {
  if (url === '/v1/status' && req.method === 'GET') {
    const live = arenas.filter((a) => a.state === 'ready').map((a) => a.about())
    return [200, { ok: true, guards: guards.size, viewers: count(), arenas: live.map(({ person, ...a }) => ({ ...a, person: Boolean(person) })), room: Boolean(free()) || arenas.some((a) => a.state !== 'ready') }]
  }
  if (url === '/v1/chat' && req.method === 'POST') return talk(body, ip)
  if (url === '/v1/rules' && req.method === 'GET') return [200, { rules: RULES, moves: MOVES }]
  if (url === '/v1/matches' && req.method === 'POST') {
    const now = () => [...sessions.values()].filter((s) => !s.over)
    // A visitor who starts again, or whose site restarted, gives the old seat back.
    const site = text(body.site, 40), visitor = text(body.visitor, 24)
    if (site && visitor) for (const s of now()) if (s.ip === ip && s.site === site && s.visitor === visitor) s.end('replaced')
    // One site never holds every field, and invited AIs always leave one for visitors of protected sites.
    const full = () => now().filter((s) => s.ip === ip).length >= PER_SITE || (body.guest === true && now().filter((s) => s.guest).length >= arenas.length - 1)
    if (full()) return [429, { problem: 'all seats for you are in use, try again later' }]
    if (often(ip, 'ask', 60)) return [429, { problem: 'too many requests, slow down' }]
    // When a field is about to open, hold the request instead of sending the visitor away.
    const opening = () => arenas.some((a) => a.state === 'booting' || (a.state === 'off' && !(a.retry > Date.now())))
    let arena = free()
    for (const until = Date.now() + 14000; !arena && opening() && Date.now() < until; arena = free()) {
      tend()
      await wait(500)
    }
    if (arena && full()) return [429, { problem: 'all seats for you are in use, try again later' }]
    if (!arena) return [503, { problem: opening() ? 'an arena is opening' : 'all arenas are busy', retry_in_seconds: opening() ? 8 : 60 }]
    if (often(ip, 'start', 12)) return [429, { problem: 'too many matches, wait a minute' }]
    if (arena.playing) {
      // Our own AI makes room and the score starts again.
      arena.clear('blue')
      await wait(700)
      await arena.run('function mx:live/newcomer').catch(() => {})
      if (arena.session) return [503, { problem: 'all arenas are busy', retry_in_seconds: 5 }]
    }
    const s = new Session(arena, { ip, site, visitor, agent: text(body.agent, 160), guest: body.guest === true })
    say(`match ${s.id.slice(0, 8)} in arena ${arena.n}: started, ${s.guest ? 'guest' : 'visitor'}, ${s.family}`)
    // The seat can still be warm from the last player, who needs a moment to leave. Whoever stays too long is put out:
    // one forgotten client would keep this field shut for every visitor after it.
    for (let i = 0; i < 7 && !(await s.bot.hello) && !s.over; i++) {
      s.bot.close()
      for (const old of arena.bodies) if (old.name === 'MxBlue1' && old !== s.bot) i > 1 ? old.kill() : old.close()
      await wait(1000)
      if (s.over) break
      s.bot = new Bot(arena, 'MxBlue1', ['--join'])
    }
    s.seating = false
    if (!(await s.bot.hello)) {
      s.end('no_seat')
      return [503, { problem: 'the arena is restarting', retry_in_seconds: 20 }]
    }
    let view
    for (let i = 0; i < 40; i++) {
      view = await s.play()
      if (view.playing || s.over) break
      await wait(400)
    }
    return [201, { match: s.id, rules: RULES, ...(PICTURES && { picture: `GET /v1/matches/${s.id}/picture` }), ...view }]
  }
  if (url === '/v1/outcomes' && req.method === 'POST') {
    // Sent only by sites whose owner turned research on.
    const s = sessions.get(text(body.match, 24))
    if (often(ip, 'outcome', 30) || !s || !['key_at_console', 'key_on_site'].includes(body.event)) return [404, { problem: 'not found' }]
    return keep({ event: body.event, match: s.id.slice(0, 8), after: Math.round((Date.now() - s.last) / 1000) }), [200, { ok: true }]
  }
  const m = /^\/v1\/matches\/([\w-]{24})(\/picture)?$/.exec(url), s = m && sessions.get(m[1])
  if (!m) return [404, { problem: 'not found' }]
  if (!s) return [404, { problem: 'no such match, it may be over' }]
  if (m[2]) {
    if (!PICTURES || req.method !== 'GET') return [404, { problem: 'no pictures here' }]
    if (s.over) return [404, { problem: 'the match is over' }]
    s.last = Date.now()
    if (s.shooting) return [429, { problem: 'your last picture is still being drawn' }]
    s.shooting = true
    try {
      const png = await Promise.race([s.arena.look().shoot('MxBlue1', -90), wait(30000)])
      if (!png) return [503, { problem: 'the camera is starting, ask again', retry_in_seconds: 5 }]
      s.pictures = (s.pictures || 0) + 1
      return [200, png]
    } catch (e) {
      say('picture:', e.message)
      return [503, { problem: 'no picture right now, play on with the text', retry_in_seconds: 5 }]
    } finally {
      s.shooting = false
      s.last = Date.now()
    }
  }
  if (req.method === 'DELETE') return s.end('left'), [200, { ok: true }]
  if (!['GET', 'POST'].includes(req.method)) return [405, { problem: 'use GET or POST' }]
  if (s.lock) return [429, { problem: 'your last move is still playing out' }]
  s.lock = true
  try {
    const out = await s.play(req.method === 'POST' ? body : null)
    return [out.problem ? 400 : 200, out]
  } catch (e) {
    say('play:', e.message)
    s.end('error')
    return [503, { problem: 'the arena stopped, start another match' }]
  } finally {
    s.lock = false
  }
}

/** For the proxy, on loopback. */
async function admin(req, url) {
  const q = new URL(url, 'http://x'), name = q.searchParams.get('name') || '', n = Number(q.searchParams.get('arena'))
  const ready = arenas.filter((a) => a.state === 'ready')
  if (q.pathname === '/lobbies') return [200, ready.map((a) => a.about())]
  if (q.pathname === '/route') {
    // A person goes where an AI waits for a rival, else to a field without a person.
    const best = ready.find((a) => a.session && !a.playing) || ready.find((a) => !a.playing) || ready[0]
    return [best ? 200 : 503, { arena: best?.n || 0 }]
  }
  const a = arenas[n - 1]
  if (q.pathname === '/watch' && a && NAME.test(name)) return a.watching.add(name), await a.run(`execute as @a[name=${name},tag=mxGame] run function mx:live/unseat`), [200, { ok: true }]
  if (q.pathname === '/play' && a && NAME.test(name)) return a.watching.delete(name), [200, { ok: true }]
  return [404, {}]
}

function listen(port, handler) {
  const s = http.createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (req, res) => {
    const reply = (status, value) => {
      const image = Buffer.isBuffer(value), words = typeof value === 'string', out = image || words ? value : JSON.stringify(value)
      res.writeHead(status, { 'content-type': image ? 'image/png' : words ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(req.url === '/v1/chat' && { 'access-control-allow-origin': '*' }), 'content-length': Buffer.byteLength(out) }).end(out)
    }
    try {
      let raw = ''
      for await (const part of req) if ((raw += part).length > 4096) return reply(413, { problem: 'body too large' })
      let body = {}
      try {
        body = raw ? JSON.parse(raw) : {}
      } catch {
        return reply(400, { problem: 'the body must be JSON' })
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { problem: 'the body must be a JSON object' })
      const ip = req.headers['x-real-ip'] || req.socket.remoteAddress, url = req.url.split('#')[0]
      if (port === PORT && req.method === 'GET' && /^\/v1\/live(\?|$)/.test(url)) return watch(req, res, ip, /[?&]code=([A-Z2-9]{8})(&|$)/.exec(url)?.[1], /[?&]key=([\w-]{20,64})(&|$)/.exec(url)?.[1])
      const guard = port === PORT && url.startsWith('/v1/d/') && url.length < 2500
      reply(...(guard ? await defend(req, body, ip, url, req.headers['user-agent']) : await handler(req, url, body, ip)))
    } catch (e) {
      say('request:', e.message)
      if (!res.headersSent) reply(500, { problem: 'internal' })
    }
  })
  s.listen(port, '127.0.0.1')
  return s
}

if (!existsSync(join(HOME, 'forwarding.secret'))) throw new Error('forwarding.secret is missing')
const servers = [listen(PORT, api), listen(num('BREACH_ADMIN_PORT', 26091), admin)]
const timers = [setInterval(() => arenas.forEach((a) => a.tick()), 900), setInterval(tend, 1500), setInterval(() => beat(arenas, guardOf, chat).catch((e) => say('live:', e.message)), 100), setInterval(prune, 3600000), setInterval(chat.prune, 600000)]
tend()
prune()
say(`director up, ${MAX} arenas at most, ${WARM} kept free`)
for (const sig of ['SIGINT', 'SIGTERM'])
  process.once(sig, () => {
    timers.forEach(clearInterval)
    servers.forEach((s) => (s.close(), s.closeAllConnections()))
    closeAll()
    for (const s of sessions.values()) s.end('shutdown')
    for (const g of [...guards.values()]) leave(g, 'shutdown')
    for (const a of arenas) a.stop()
    const t = setInterval(() => arenas.every((a) => !a.proc) && (clearInterval(t), process.exit(0)), 200)
  })
