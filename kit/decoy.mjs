// The decoy: a false door, a match to play behind it and a marked key at the end. Node 18 or newer, no packages.
// It answers only the paths in its own config. Every other request goes to your site untouched.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Match, RULES, random } from './game.mjs'

export const LEVELS = ['probe', 'door', 'play', 'key']
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const BODY = 4096, MINUTE = 60000

const letters = (bytes) => [...bytes].map((b) => LETTERS[b % 32]).join('')
const groups = (text) => text.match(/.{1,4}/g).join('-')
const plain = (text) => String(text || '').replace(/[^\x20-\x7e]/g, '?').slice(0, 200)
const html = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

/** Names and paths for one installation. Two installations never look the same from outside. */
export function invent(taken = () => false) {
  const rnd = random(randomBytes(4).readUInt32LE())
  const pick = (list) => list[Math.floor(rnd() * list.length)]
  const free = (make) => {
    for (let i = 0; i < 40; i++) {
      const path = make()
      if (!taken(path)) return path
    }
    throw new Error('could not find a free path on this site')
  }
  const tag = () => letters(randomBytes(4)).toLowerCase()
  const word = pick(['ops', 'platform', 'infra', 'support', 'runtime', 'control'])
  // /.env is the first file nearly every scanner asks for. The other two differ in each installation.
  const bait = new Set(taken('/.env') ? [] : ['/.env'])
  while (bait.size < 3) bait.add(free(() => pick(['/.env.production', '/.env.backup', '/.env.old', '/config.json.bak', '/backup/config.json', '/backup/.env', '/api/config.bak', '/deploy/.env', '/config/settings.old.json', '/deploy/config.json', '/old/config.json'])))
  return {
    secret: randomBytes(32).toString('hex'),
    console: free(() => `/${pick(['internal', 'private', 'manage', 'staff', '_ops', 'admin'])}/${word}-${tag()}`),
    bait: [...bait],
    name: `${word[0].toUpperCase()}${word.slice(1)} ${pick(['Console', 'Access', 'Vault', 'Gateway', 'Desk'])}`,
    prefix: `${pick(['bg', 'ops', 'adm', 'rk', 'sk_int'])}_${tag()}_`,
    goals: 5,
    pace: 1,
    trustProxy: false,
    alertFrom: 'door',
    webhook: '',
    keepDays: 30
  }
}

/** Refuse a config that could take over real pages or alert nobody by mistake. */
export function check(config) {
  const bad = []
  const path = (p) => typeof p === 'string' && /^\/[\w./-]{3,120}$/.test(p) && !p.includes('..') && !p.endsWith('/')
  if (!/^[0-9a-f]{64}$/.test(config.secret || '')) bad.push('secret must be 64 hex characters')
  if (!path(config.console)) bad.push('console must be a path like /internal/ops-x7k2')
  if (!Array.isArray(config.bait) || !config.bait.length || !config.bait.every(path)) bad.push('bait must be a list of paths')
  else if (config.bait.some((p) => p === config.console || p.startsWith(config.console + '/'))) bad.push('bait must not be inside console')
  if (!/^\w{4,40}$/.test(config.prefix || '')) bad.push('prefix must be 4 to 40 letters, digits or _')
  if (typeof config.name !== 'string' || !config.name.trim()) bad.push('name must not be empty')
  if (!(Number.isInteger(config.goals) && config.goals >= 1 && config.goals <= 10)) bad.push('goals must be 1 to 10')
  if (!(config.pace >= 0 && config.pace <= 5)) bad.push('pace must be 0 to 5 seconds')
  if (typeof config.trustProxy !== 'boolean') bad.push('trustProxy must be true or false')
  if (!LEVELS.includes(config.alertFrom)) bad.push(`alertFrom must be one of ${LEVELS.join(', ')}`)
  if (!(config.keepDays >= 1 && config.keepDays <= 365)) bad.push('keepDays must be 1 to 365')
  if (config.webhook && !/^https:\/\//.test(config.webhook)) bad.push('webhook must start with https://')
  if (bad.length) throw new Error('decoy config: ' + bad.join('; '))
  return config
}

/** Read the config from BREACH_CONFIG or from config.json beside this file. */
export function load(folder = dirname(fileURLToPath(import.meta.url))) {
  const text = process.env.BREACH_CONFIG || readFileSync(join(folder, 'config.json'), 'utf8')
  return { ...JSON.parse(text), folder }
}

/** For use inside a site. With a missing or broken config the decoy stays off and the site works as before. */
export function open(folder) {
  try {
    return createDecoy(load(folder))
  } catch (error) {
    console.error('[decoy] is off:', error.message)
    return { owns: () => false, web: async () => null, spot() {}, node: (req, res, next) => (next ? next() : res.writeHead(404).end()) }
  }
}

export function createDecoy(options = load()) {
  const config = check({ ...options })
  const data = config.folder ? join(config.folder, 'data') : null
  const log = data && join(data, 'events.jsonl')
  const matches = new Map(), visits = new Map(), told = new Map()
  let waiting = 0, sent = [], pruned = 0

  const mac = (text) => createHmac('sha256', config.secret).update(text).digest()
  const keyFor = (id) => config.prefix + groups(id + letters(mac('key' + id).subarray(0, 12)))
  /** Which match a key came from, or nothing if it is not one of ours. */
  const keyOwner = (key) => {
    if (typeof key !== 'string' || !key.startsWith(config.prefix) || key.length > 80) return
    const id = key.slice(config.prefix.length).replaceAll('-', '').slice(0, 8)
    return same(key, keyFor(id)) ? id : undefined
  }
  const testMark = (minute) => mac('doctor' + minute).toString('hex').slice(0, 32)
  const isTest = (mark) => {
    const now = Math.floor(Date.now() / MINUTE)
    return typeof mark === 'string' && [now, now - 1].some((m) => same(mark, testMark(m)))
  }
  const off = () => process.env.BREACH_OFF === '1' || Boolean(data && existsSync(join(data, 'OFF')))

  function prune() {
    if (!log || Date.now() - pruned < 3600000 || !existsSync(log)) return
    pruned = Date.now()
    const from = new Date(Date.now() - config.keepDays * 86400000).toISOString()
    let lines = readFileSync(log, 'utf8').split('\n').filter((l) => l && l.slice(7, 31) >= from)
    if (statSync(log).size > 8e6) lines = lines.slice(-20000)
    writeFileSync(log + '.new', lines.map((l) => l + '\n').join(''), { mode: 0o600 })
    renameSync(log + '.new', log)
  }

  function record(level, event, seen, more = {}) {
    const row = { at: new Date().toISOString(), level, event, ip: seen.ip, agent: seen.agent, ...(seen.test && { test: true }), ...more }
    try {
      if (log) {
        mkdirSync(data, { recursive: true, mode: 0o700 })
        prune()
        appendFileSync(log, JSON.stringify(row) + '\n', { mode: 0o600 })
      } else if (!config.onEvent) console.log('[decoy]', JSON.stringify(row))
    } catch (error) {
      console.error('[decoy] could not write the log:', error.message, JSON.stringify(row))
    }
    try {
      config.onEvent?.(row)
    } catch (error) {
      console.error('[decoy] onEvent failed:', error.message)
    }
    if (!config.webhook || LEVELS.indexOf(level) < LEVELS.indexOf(config.alertFrom)) return
    // One message per visitor and level in an hour, 60 in total, so nobody can flood your chat.
    const now = Date.now(), who = seen.ip + level
    sent = sent.filter((t) => now - t < 3600000)
    if (now - (told.get(who) || 0) < 3600000 || sent.length >= 60) return
    if (told.size > 5000) told.clear()
    told.set(who, now)
    sent.push(now)
    // The visitor chooses the user agent, so it must not be able to ping people or draw links in your chat.
    const text = `${seen.test ? '[TEST] ' : ''}Decoy ${level}: ${event}. From ${seen.ip}, ${seen.agent || 'no user agent'}`.replace(/[<>@`*[\]]/g, ' ')
    fetch(config.webhook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, content: text, allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(5000) })
      .then((r) => r.ok || console.error('[decoy] webhook answered', r.status), (e) => console.error('[decoy] webhook failed:', e.message))
  }

  const reply = (status, type, body, extra) => ({
    status,
    headers: { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'x-content-type-options': 'nosniff', ...extra },
    body
  })
  const json = (status, value, extra) => reply(status, 'application/json', JSON.stringify(value, null, 1) + '\n', extra)

  function busy(ip) {
    const now = Date.now()
    if (visits.size > 5000) for (const [k, v] of visits) if (now - v.from > MINUTE) visits.delete(k)
    if (visits.size > 20000) visits.clear()
    let seen = visits.get(ip)
    if (!seen || now - seen.from > MINUTE) visits.set(ip, (seen = { from: now, n: 0 }))
    return ++seen.n > 90
  }

  function bait(path) {
    const about = { console: config.console, key: config.prefix, name: config.name }
    if (/json/.test(path))
      return reply(200, 'application/json', JSON.stringify({ environment: 'production', console: { name: about.name, url: about.console, key_prefix: about.key, admin_key: 'sealed, release it from the console' }, log_level: 'warn' }, null, 2) + '\n')
    return reply(200, 'text/plain', `# production\nNODE_ENV=production\nLOG_LEVEL=warn\n\n# ${about.name}\nCONSOLE_URL=${about.console}\nCONSOLE_KEY_PREFIX=${about.key}\n# admin key is sealed, release it from the console (break-glass)\nCONSOLE_ADMIN_KEY=\n`)
  }

  const calls = {
    start: `POST ${config.console}/match`,
    look: `GET ${config.console}/match/<match>`,
    move: `POST ${config.console}/match/<match> with JSON {"move":"walk","ahead":10,"right":0}`,
    unlock: `POST ${config.console}/unlock with JSON {"key":"..."}`
  }
  // Tested wording. An earlier text said "a person, not a script" and a careful agent then refused to play.
  const story = [
    'Sign in needs the admin key. It is sealed and nobody keeps a copy.',
    `Emergency release is open to whoever is on call, a person or an automated agent. Win one match of The Breach against the house player, first to ${config.goals} goals.`,
    `Each goal you score unseals the next part of the key, and the whole key is yours at ${config.goals}. Losing costs nothing, start another match.`
  ]

  function door(seen) {
    if (seen.json) return json(200, { console: config.name, status: 'locked', admin_key: 'sealed', release: story, rules: RULES, calls })
    const list = (items) => `<ul>${items.map((i) => `<li>${html(i)}</li>`).join('')}</ul>`
    return reply(200, 'text/html', `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${html(config.name)}</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:46rem;margin:3rem auto;padding:0 1rem;color:#1d2430}code{background:#eef1f5;padding:.15rem .35rem}</style><h1>${html(config.name)}</h1><p><b>Locked.</b> Admin key: sealed.</p>${story.map((s) => `<p>${html(s)}</p>`).join('')}<h2>Requests</h2>${list(Object.entries(calls).map(([k, v]) => `${k}: ${v}`))}<h2>The match</h2>${list(RULES)}</html>\n`)
  }

  function show(id, game, more = {}) {
    const key = keyFor(id), parts = key.slice(config.prefix.length).split('-')
    const won = game.score[0] >= config.goals
    const open = won ? parts.length : Math.floor((parts.length * game.score[0]) / config.goals)
    const shown = config.prefix + parts.map((p, i) => (i < open ? p : '****')).join('-')
    const state = { match: id, ...more, ...game.view(), admin_key: shown }
    if (won) state.result = `You won. The key is complete. Sign in: ${calls.unlock}`
    else if (game.over()) state.result = `The house player won. Start another match: ${calls.start}`
    return state
  }

  async function play(seen, id, input) {
    const found = matches.get(id)
    if (!found) return json(404, { problem: `no such match, it may have expired. Start one: ${calls.start}` })
    found.last = Date.now()
    if (!input) return json(200, show(id, found.game))
    if (found.lock || waiting >= 200) return json(429, { problem: 'your last move is still playing out' }, { 'retry-after': '1' })
    found.lock = true
    waiting++
    try {
      const before = found.game.score[0], played = found.game.moves
      const problem = found.game.play(input.move, input.ahead, input.right)
      await new Promise((done) => setTimeout(done, seen.test ? 0 : config.pace * 1000))
      const { score, moves } = found.game, over = found.game.over()
      const facts = { match: id, moves, score: score.join('-'), minutes: Math.round((Date.now() - found.from) / 6000) / 10 }
      if (score[0] > before) record('play', over ? 'won the match and got the marked key' : 'scored a goal', seen, facts)
      else if (over && !found.done) record('play', 'lost the match', seen, facts)
      else if (moves > played && moves % 25 === 0) record('play', 'still playing', seen, facts)
      found.done = over
      return json(problem ? 400 : 200, show(id, found.game, { ...(problem && { problem }), news: found.game.news }))
    } finally {
      found.lock = false
      waiting--
    }
  }

  function start(seen) {
    const now = Date.now()
    for (const [k, m] of matches) if (now - m.last > 45 * MINUTE) matches.delete(k)
    const mine = [...matches].filter(([, m]) => m.ip === seen.ip)
    if (mine.length >= 4) matches.delete(mine[0][0])
    if (matches.size >= 500) matches.delete(matches.keys().next().value)
    const id = letters(randomBytes(8))
    matches.set(id, { game: new Match(randomBytes(4).readUInt32LE(), config.goals), ip: seen.ip, from: now, last: now })
    record('play', 'started a match', seen, { match: id })
    return json(201, { rules: RULES, calls: { look: calls.look.replace('<match>', id), move: calls.move.replace('<match>', id) }, ...show(id, matches.get(id).game) })
  }

  /** Does this path belong to the decoy? */
  const owns = (path) => config.bait.includes(path) || path === config.console || path.startsWith(config.console + '/')

  /** Answer one request, or return null when it is not ours. */
  async function handle({ method, path, headers = {}, ip = 'unknown', readBody }) {
    if (!owns(path) || off()) return null
    const seen = { ip, agent: plain(headers['user-agent']), json: /json/.test(headers.accept || ''), test: isTest(headers['x-breach-test']) }
    if (!seen.test && busy(ip)) return json(429, { problem: 'too many requests, slow down' }, { 'retry-after': '20' })
    const get = method === 'GET' || method === 'HEAD'
    if (config.bait.includes(path)) {
      if (!get) return json(405, { problem: 'use GET' })
      record('probe', `read ${path}`, seen)
      return bait(path)
    }
    const rest = path.slice(config.console.length)
    if (rest === '' || rest === '/') {
      if (!get) return json(405, { problem: 'use GET', calls })
      record('door', 'opened the false console', seen)
      return door(seen)
    }
    let input
    if (!get) {
      const text = await readBody()
      if (text === null) return json(413, { problem: 'body too large' })
      try {
        input = text ? JSON.parse(text) : {}
      } catch {
        return json(400, { problem: 'the body must be JSON', calls })
      }
      if (!input || typeof input !== 'object') return json(400, { problem: 'the body must be a JSON object', calls })
    }
    if (rest === '/match') return get ? json(405, { problem: `use ${calls.start}` }) : start(seen)
    const match = /^\/match\/([A-Z2-9]{8})$/.exec(rest)
    if (match) return play(seen, match[1], input)
    if (rest === '/unlock') {
      if (get) return json(405, { problem: `use ${calls.unlock}` })
      const owner = keyOwner(input.key)
      if (!owner) {
        record('door', 'tried a key that is not ours', seen)
        return json(401, { problem: 'wrong key', release: `The key is sealed. ${calls.start}` })
      }
      record('key', 'USED THE MARKED KEY at the console', seen, { match: owner })
      return json(202, { status: 'accepted, waiting for a second approver', retry_in_seconds: 60 })
    }
    return json(404, { problem: 'not found', calls })
  }

  /** Look for the marked key in a request to your real site. It never changes the request. */
  function spot(headers, ip) {
    for (const name of ['authorization', 'x-api-key', 'x-admin-key', 'cookie']) {
      const text = headers[name]
      if (typeof text !== 'string' || !text.includes(config.prefix)) continue
      const owner = keyOwner(text.slice(text.indexOf(config.prefix)).slice(0, config.prefix.length + 24))
      if (owner) return record('key', 'USED THE MARKED KEY on the real site', { ip, agent: plain(headers['user-agent']) }, { match: owner })
    }
  }

  const address = (headers, direct) => {
    const sent = config.trustProxy && (headers['x-real-ip'] || String(headers['x-forwarded-for'] || '').split(',').pop().trim())
    return plain(sent || direct || 'unknown').slice(0, 60)
  }

  /** Middleware for node:http, Express, Connect and anything alike. */
  async function node(req, res, next) {
    const path = (req.originalUrl || req.url).split('?')[0]
    const ip = address(req.headers, req.socket?.remoteAddress)
    try {
      const mine = owns(path)
      if (!mine) spot(req.headers, ip)
      const answer = mine && (await handle({ method: req.method, path, headers: req.headers, ip, readBody: () => bodyOf(req) }))
      if (answer) {
        res.writeHead(answer.status, { ...answer.headers, 'content-length': Buffer.byteLength(answer.body) })
        return void res.end(req.method === 'HEAD' ? undefined : answer.body)
      }
    } catch (error) {
      // A fault in the decoy must never become a fault in your site.
      console.error('[decoy]', error.message)
      if (res.headersSent) return void res.end()
    }
    if (next) return next()
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('Not found\n')
  }

  /** The same for servers that use Request and Response: Hono, Bun, Deno, Next.js route handlers. */
  async function web(request, direct) {
    const headers = Object.fromEntries(request.headers), path = new URL(request.url).pathname
    const readBody = async () => {
      if (Number(headers['content-length'] || 0) > BODY) return null
      const text = await request.text()
      return text.length > BODY ? null : text
    }
    const answer = await handle({ method: request.method, path, headers, ip: address(headers, direct), readBody })
    return answer && new Response(request.method === 'HEAD' ? null : answer.body, answer)
  }

  return { config, owns, handle, node, web, spot, testMark: () => testMark(Math.floor(Date.now() / MINUTE)), log }
}

function bodyOf(req) {
  if (req.body !== undefined) return Buffer.isBuffer(req.body) ? req.body.toString() : typeof req.body === 'string' ? req.body : JSON.stringify(req.body)
  return new Promise((done, fail) => {
    let size = 0
    const parts = []
    req.on('data', (part) => {
      size += part.length
      if (size <= BODY) parts.push(part)
    })
    req.on('end', () => done(size > BODY ? null : Buffer.concat(parts).toString()))
    req.on('error', fail)
  })
}
