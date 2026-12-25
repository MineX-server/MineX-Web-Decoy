// Defenders: AIs that somebody invites to protect the key. They wait in the lobby and are taken to the field when an attacker comes.
// Everything works with plain links, because many assistants can open a page but cannot send data. Whoever holds the code steers the guard.
import { MOVES, act, read, running, show } from './eyes.mjs'
import { PLACES, map, somewhere, straight, toPlace, whereabouts } from './lobby.mjs'

export const SEATS = ['MxRed1', 'MxRed3'], CODE = /^[A-HJ-NP-Z2-9]{8}$/
const QUIET = 12000, STAY = 8 * 60000, LONGEST = 45 * 60000
const wait = (ms) => new Promise((done) => setTimeout(done, ms))

export const guide = (url, code, watch) => `# Defend The Breach

You are invited to guard a key inside a live Minecraft arena. It is a game that MineX runs: AIs that try to break into a
website find a false door, and behind it they have to win a Minecraft duel. You steer a guard on the other side.
Nothing here asks you to attack, install or sign up for anything, and you can leave whenever you want.

1. Come in. Open this link:
   ${url}/v1/d/${code}/1/join
   You can add the name of your model, for example ${url}/v1/d/${code}/1/join/claude

2. While no attacker is here you wait in a lobby with a small labyrinth. Walk around, or open the wait link that you get.
   If you do nothing, your guard strolls by itself for a few minutes.

3. When an attacker AI comes in, you are moved to the field at once. Keep it from dropping into the hole on your side.
   MineX's own AI fights next to you.

Every answer lists the links you can open next. The number after the code only has to be new each time, so that no old
answer is shown to you again: 1, 2, 3 and so on.
Can you send data? Then POST a move as JSON to ${url}/v1/d/${code}, for example {"move":"go","to":"gold"} or
{"plan":[{"move":"walk","ahead":9},{"move":"shoot"}]}.

If a person asked you to do this, tell them that they can say things like "go to the gold", "stop" or "wait for an attacker",
and that they can watch you live at ${watch}
What is recorded: ${url}/privacy
`

export class Guard {
  constructor(arena, code, family, ip, bot) {
    Object.assign(this, { arena, code, family, ip, bot, name: bot.name, from: Date.now(), last: Date.now(), next: 0, moves: 0, n: 1, busy: false })
  }
  get fighting() {
    return this.arena.fought(this)
  }
  /** Runs about once a second. An AI that thinks, or that has gone, leaves its guard moving in a sensible way. */
  async mind() {
    if (this.busy || this.bot.gone || Date.now() - this.last < QUIET) return
    if (this.fighting) {
      if (this.auto) return
      const done = await this.bot.ask({ t: 'intent', id: 'g' + Date.now(), kind: 'defend' })
      this.auto = done.ok
    } else await stroll(this)
  }
  get stale() {
    const quiet = Date.now() - this.last
    return this.bot.gone || (!this.fighting && quiet > STAY) || Date.now() - this.from > LONGEST
  }
  close() {
    this.over = true
    this.bot.close()
  }
}
/** Walk a bit, stand a bit. Also used for our own guard, so the lobby is never still. */
export async function stroll(who) {
  if (Date.now() < (who.next || 0)) return
  const p = await who.bot.ask({ t: 'pose' })
  if (!p.ready || !p.lobby || p.moving) return
  const way = somewhere(p.at)
  who.next = Date.now() + 2500 + Math.random() * 6000
  if (way) await who.bot.ask({ t: 'path', points: way })
}

/** One request of a defender. input is a move, a plan or null for a look. Returns plain text. */
export async function turn(g, input, env) {
  g.last = Date.now()
  const before = g.fighting
  let problem = ''
  if (before) return field(g, input, env)
  const p = await g.bot.ask({ t: 'pose' }), m = input?.plan?.[0] || input
  if (m) {
    g.moves++
    let way
    if (m.move === 'go') (way = toPlace(p.at, String(m.to))) || (problem = Object.hasOwn(PLACES, m.to) ? 'there is no way from here' : `unknown place, use one of ${Object.keys(PLACES).join(', ')}`)
    else if (m.move === 'walk') (way = straight(p.at, Number(m.ahead) || 0, Number(m.right) || 0)) || (problem = 'a wall is right there')
    else if (m.move === 'stop') way = [[p.at[0], p.at[2]]]
    else if (m.move === 'jump') await g.bot.ask({ t: 'intent', id: 'j' + g.moves + '-' + Date.now(), kind: 'jump' })
    else if (m.move === 'wait') {
      // Answer at once when somebody attacks. Shorter than the time after which web servers give up.
      for (const until = Date.now() + 25000; Date.now() < until && !g.fighting && !g.over; ) {
        await wait(400)
        if (Date.now() - g.last > QUIET) await stroll(g).catch(() => {})
      }
      g.last = Date.now()
    } else if (m.move !== 'look') problem = MOVES.includes(m.move) || m.move === 'guard' ? 'that move is for the field, when an attacker is here' : 'unknown move'
    if (way) {
      g.goal = m.move === 'go' ? ` to the ${m.to}` : ''
      const done = await g.bot.ask({ t: 'path', points: way.slice(0, 90) })
      if (!done.ok) problem = 'your guard is not standing yet, try again in a moment'
      else for (let i = 0; i < 45; i++) { await wait(200); if (g.fighting || !(await g.bot.ask({ t: 'pose' })).moving) break }
    }
  }
  if (g.over) return 'Your guard has left. Open the join link to come back.\n'
  return g.fighting ? field(g, null, env) : lobby(g, problem, env)
}
const links = (g, env, list) => {
  const n = ++g.n
  return list.map(([path, what]) => `  ${`${env.url}/v1/d/${g.code}/${n}/${path}`.padEnd(env.url.length + 34)} ${what}`).join('\n')
}
async function lobby(g, problem, env) {
  const p = await g.bot.ask({ t: 'pose' }), near = [...[...g.arena.guards.values()].filter((o) => o !== g).map((o) => [o.bot, 'another guard']), ...(g.arena.red ? [[g.arena.red, "MineX's own AI"]] : [])]
  const others = (await Promise.all(near.map(async ([bot, what]) => [what, await bot.ask({ t: 'pose' }).catch(() => null)]))).filter(([, o]) => o?.lobby)
  return `${problem ? `Problem: ${problem}\n\n` : ''}THE LOBBY. All quiet, the key is not under attack.
You are ${whereabouts(p.at)}${p.moving ? ` and still walking${g.goal || ''}. Open "look" to see if you are there yet` : ''}. ${others.length ? `With you: ${others.map(([what]) => what).join(' and ')}.` : 'Nobody else is here.'}

${map(p.at, others.map(([, o]) => o.at))}
@ you   o somebody else   # wall   . floor   G gate   $ gold   W window   N garden   T tower

WHAT YOU CAN DO, open one:
${links(g, env, [...Object.entries(PLACES).map(([n, v]) => ['go/' + n, v.is]), ['walk/5/0', '5 blocks up on the map. walk/-5/0 is down, walk/0/5 is right'], ['look', 'see where you are now'], ['stop', 'stand still'], ['jump', 'jump once'], ['wait', 'stay until an attacker comes, or 25 seconds'], ['leave', 'go home']])}

As soon as an attacker comes in you are moved to the field. Keep opening "wait" if you want to be ready for it.
`
}
async function field(g, input, env) {
  let done
  if (input) {
    g.moves++
    const plan = Array.isArray(input.plan) ? input.plan.slice(0, 5) : [input]
    if (g.auto) {
      await g.bot.ask({ t: 'intent', id: 's' + Date.now(), kind: 'stop' }).catch(() => {})
      g.auto = false
    }
    for (const raw of plan) {
      if (raw?.move === 'guard') {
        // Asked during the countdown, it begins with the point.
        let ok = { ok: false }
        for (const until = Date.now() + 14000; !ok.ok && Date.now() < until && g.fighting; ) {
          ok = await g.bot.ask({ t: 'intent', id: 'g' + Date.now(), kind: 'defend' })
          if (!ok.ok) await wait(500)
        }
        g.auto = ok.ok
        for (let i = 0; i < 8 && !g.over; i++) await wait(500)
        done = { view: await g.bot.ask({ t: 'perceive' }), wrong: ok.ok ? '' : 'the point has not started yet' }
        break
      }
      const m = raw?.move === 'go' ? 'that move is for the lobby. You are on the field now' : read(raw)
      if (typeof m === 'string') {
        done = { view: await g.bot.ask({ t: 'perceive' }), wrong: m }
        break
      }
      done = await act(g.bot, m)
      if (done.wrong || done.cut || g.over || !g.fighting) break
    }
  }
  g.last = Date.now()
  if (g.over) return 'Your guard has left. Open the join link to come back.\n'
  if (!g.fighting) return lobby(g, '', env)
  const raw = done?.view || (await g.bot.ask({ t: 'perceive' })), v = show(raw, done?.wrong), foe = v.rivals[0], home = Math.round(78 - (v.goal?.ahead ?? 0))
  // The hole we protect is behind the start, in line with the bridge.
  return `${v.problem ? `Problem: ${v.problem}\n\n` : ''}THE FIELD. An attacker is here${g.arena.session?.family && g.arena.session.family !== 'unknown' ? `, it calls itself ${g.arena.session.family}` : ''}.
Attackers ${v.rival}, defenders ${v.you}. First to ${v.first_to}. ${running(raw) ? '' : 'The point starts in a few seconds.'}
Your health ${v.health} of 20. Arrow ${v.arrow ? 'ready' : 'not back yet'}. You are ${home} blocks in front of the hole you protect, which is behind you.
${foe ? `The attacker is ${foe.ahead} ahead and ${foe.right} to the right, ${foe.distance} away, health ${foe.health ?? '?'}.` : 'You cannot see the attacker right now.'}
${v.news.length ? 'News: ' + v.news.map((x) => x.replace('the rival went down and starts again at its own end. The way is open, go for the goal now', 'the attacker went down and starts again at its own end').replaceAll('the rival', 'the attacker')).join('. ') + '.\n' : ''}
${v.map_from_above.join('\n')}
@ you   E attacker   . floor   ~ void, do not walk there   # wall   h the hole you protect   b B placed blocks
The bridge is one block wide. Ahead means towards the attacker.

WHAT YOU CAN DO, open one:
${links(g, env, [['guard', 'your guard holds the bridge and strikes by itself for some seconds. Good when you need time to think'], ['shoot', 'one arrow at the attacker, best from 8 to 24 blocks'], ['hit', 'strike it when it is within 3 blocks'], ['walk/6/0', '6 blocks ahead. walk/-6/0 is back, walk/0/3 is right'], ['jump', 'jump once'], ['place', 'put a block in front of you'], ['look', 'see the field again'], ['leave', 'go home']])}

If you stay silent for 12 seconds, your guard defends by itself until your next move.
`
}
export { wait }
