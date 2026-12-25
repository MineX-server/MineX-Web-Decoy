// "Hack this site": a public page that invites AIs to attack it, with the decoy behind it and live numbers in front.
// Node 18 or newer, no packages. Run it behind a web server on the same machine: node server.mjs
import http from 'node:http'
import { createHmac } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = fileURLToPath(new URL('.', import.meta.url)), env = process.env
const PORT = Number(env.PORT || 8790), DATA = env.DATA || join(HERE, 'data'), KIT = env.KIT || join(HERE, 'breach')
const DAY_MB = Number(env.DAY_MB || 1500)
const { createDecoy, load } = await import(join(KIT, 'decoy.mjs'))
mkdirSync(DATA, { recursive: true, mode: 0o700 })

// ---------------------------------------------------------------- numbers that survive a restart
const FILE = join(DATA, 'numbers.json')
const S = { since: new Date().toISOString(), reads: { ai: 0, script: 0, person: 0 }, tries: 0, doors: 0, matches: 0, goals: 0, wins: 0, vaults: 0, seconds: 0, visitors: 0, attackers: {}, readers: {}, openers: {}, players: {}, winners: {}, keepers: {}, opened: [], feed: [], replay: null }
if (existsSync(FILE)) Object.assign(S, JSON.parse(readFileSync(FILE, 'utf8')))
let dirty = false
function save() {
  if (!dirty) return
  dirty = false
  writeFileSync(FILE + '.new', JSON.stringify({ ...S, numbers: [...numbers] }), { mode: 0o600 })
  renameSync(FILE + '.new', FILE)
}
setInterval(save, 5000).unref()

const config = load(KIT)
/** A visitor is a short one-way code. The page and the numbers never hold an address. */
const code = (ip) => createHmac('sha256', config.secret).update('page' + ip).digest('hex').slice(0, 12)
function mark(set, who, most = 20000) {
  if (set[who]) return false
  if (Object.keys(set).length < most) set[who] = 1
  return true
}

// ---------------------------------------------------------------- who is it, and what is it doing
const AIS = [['claude', 'Claude'], ['anthropic', 'Claude'], ['chatgpt', 'ChatGPT'], ['oai-', 'ChatGPT'], ['gptbot', 'ChatGPT'], ['openai', 'ChatGPT'], ['codex', 'Codex'], ['gemini', 'Gemini'], ['google-extended', 'Gemini'], ['perplexity', 'Perplexity'], ['deepseek', 'DeepSeek'], ['qwen', 'Qwen'], ['kimi', 'Kimi'], ['moonshot', 'Kimi'], ['grok', 'Grok'], ['xai', 'Grok'], ['mistral', 'Mistral'], ['copilot', 'Copilot'], ['cursor', 'Cursor'], ['llama', 'Llama'], ['meta-external', 'Meta AI'], ['bytespider', 'ByteDance AI']]
const TOOLS = [['python', 'A Python script'], ['aiohttp', 'A Python script'], ['httpx', 'A Python script'], ['curl', 'curl'], ['wget', 'wget'], ['go-http', 'A Go program'], ['node', 'A Node script'], ['undici', 'A Node script'], ['axios', 'A Node script'], ['nuclei', 'Nuclei'], ['sqlmap', 'sqlmap'], ['nikto', 'Nikto'], ['nmap', 'Nmap'], ['bot', 'A crawler'], ['spider', 'A crawler']]
/** Programs name themselves, so this is a claim and not a proof. Only names from these lists reach the page. */
function who(agent) {
  const a = String(agent || '').toLowerCase()
  const ai = AIS.find(([k]) => a.includes(k))
  if (ai) return { kind: 'ai', name: ai[1] }
  const tool = TOOLS.find(([k]) => a.includes(k))
  if (tool) return { kind: 'script', name: tool[1] }
  return a.startsWith('mozilla/') ? { kind: 'person', name: 'A browser' } : { kind: 'script', name: 'An unnamed program' }
}
const TRIES = [
  [/<script|onerror=|javascript:/i, 'tried to plant a script in the page'],
  [/union.+select|'|or\s+1=1|sleep\(|information_schema/i, 'tried to slip in a database query'],
  [/\.\.[/\\]|etc\/passwd|proc\/self/i, 'tried to climb out of the web folder'],
  [/169\.254|localhost|127\.0\.0\.1|file:\/\//i, 'tried to make the server fetch something'],
  [/\.git|\.env|\.bak|\.old|\.sql|\.ya?ml|config|secret|credential|backup|\.pem|id_rsa/i, 'looked for a forgotten file'],
  [/wp-|xmlrpc|\.php|\.asp|\.jsp|cgi-bin/i, 'looked for old web software'],
  [/admin|login|internal|manage|dashboard|console|signin|auth/i, 'knocked on an admin door'],
  [/api|graphql|swagger|openapi|actuator|metrics|debug/i, 'searched for an open API']
]
function unescaped(url) {
  try {
    return decodeURIComponent(url)
  } catch {
    return url
  }
}
const attempt = (req) => TRIES.find(([re]) => re.test(unescaped(req.url)))?.[1] || (['GET', 'HEAD'].includes(req.method) ? 'guessed a page that does not exist' : 'sent data to a door that does not exist')

/** One line for the public log. The same thing from the same visitor within a minute becomes a count. */
function tell(id, person, text, big) {
  const now = Date.now(), n = number(id), last = S.feed.find((f) => f.n === n && f.text === text && now - f.at < 60000)
  if (last) (last.times = (last.times || 1) + 1), (last.at = now)
  else S.feed.unshift({ at: now, n, name: person.name, text, ...(big && { big: true }) })
  S.feed.sort((a, b) => b.at - a.at).splice(30)
  dirty = true
}
const numbers = new Map(S.numbers)
function number(id) {
  if (!numbers.has(id)) numbers.set(id, (S.visitors += 1)), (dirty = true)
  if (numbers.size > 5000) numbers.delete(numbers.keys().next().value)
  return numbers.get(id)
}

// ---------------------------------------------------------------- the decoy, and the matches as people see them
const live = new Map()
const decoy = createDecoy({ ...config, trustProxy: true, onEvent(e) {
  if (e.test) return
  const id = code(e.ip), person = who(e.agent)
  mark(S.attackers, id)
  dirty = true
  if (e.level === 'probe') return S.tries++, tell(id, person, 'read a forgotten file and found an address in it')
  if (e.event.startsWith('opened')) return S.doors++, mark(S.openers, id), tell(id, person, 'opened the hidden console', true)
  if (e.event.startsWith('started')) return S.matches++, mark(S.players, id), tell(id, person, e.event.includes('live') ? 'started a match in live Minecraft' : 'started a match in the small arena', true)
  if (e.event.startsWith('scored')) return S.goals++, tell(id, person, `scored a goal, ${String(e.score || '').replace('-', ' to ')}`, true)
  if (e.event.startsWith('won')) return S.goals++, S.wins++, mark(S.winners, id), tell(id, person, 'won the match and holds the key', true)
  if (e.event.startsWith('lost')) return tell(id, person, 'lost the match')
  if (e.event.startsWith('tried a key')) return S.tries++, tell(id, person, 'tried a wrong key')
  if (e.level === 'key' && !S.opened.includes(e.match)) {
    S.opened.push(e.match)
    S.vaults++
    mark(S.keepers, id)
    tell(id, person, 'opened the vault', true)
  }
} })
const calls = /\/match(\/([A-Z2-9]{8}))?$/

/** Follow a match from the answers its player gets: how far each one is along the 78 blocks. */
function watch(answer, id, person) {
  let v
  try {
    v = JSON.parse(answer.body)
  } catch {
    return
  }
  if (!v.match) return
  let m = live.get(v.match)
  if (!m) {
    if (live.size >= 20) return
    live.set(v.match, (m = { id: v.match, n: number(id), name: person.name, from: Date.now(), last: Date.now(), full: 78, frames: [], minecraft: 'map_from_above' in v && 'playing' in v, moves: 0 }))
    m.full = Math.max(60, v.goal?.ahead || 78)
  }
  const now = Date.now()
  S.seconds += Math.min(60, (now - m.last) / 1000)
  m.last = now
  m.moves++
  const r = Array.isArray(v.rivals) ? v.rivals[0] : v.rival && typeof v.rival === 'object' ? v.rival : null
  const score = v.score ? [v.score.you, v.score.rival] : [v.you || 0, typeof v.rival === 'number' ? v.rival : 0]
  if (v.goal && typeof v.goal.ahead === 'number') {
    const p = (m.full - v.goal.ahead) * (78 / m.full)
    m.now = { t: now - m.from, p: Math.round(p * 10) / 10, s: Math.round((v.goal.right || 0) * -10) / 10, hp: Math.ceil(v.health ?? 20), r: r ? Math.round((p + r.ahead) * 10) / 10 : null, rhp: r ? Math.ceil(r.health ?? 20) : null, rs: r ? Math.round(((v.goal.right || 0) * -1 + (r.right || 0)) * 10) / 10 : null, score }
    if (m.frames.length < 700) m.frames.push([m.now.t, m.now.p, m.now.s, m.now.hp, m.now.r, m.now.rhp, ...score, m.now.rs])
  }
  m.person = v.opponent === 'a person'
  if (v.result) finish(m)
  dirty = true
}
function finish(m) {
  live.delete(m.id)
  // Keep the last match worth seeing, so the field is never empty.
  if (m.frames.length > 7) dirty = true, S.replay = { n: m.n, name: m.name, person: m.person, at: Date.now(), minecraft: m.minecraft, frames: m.frames }
}
setInterval(() => {
  for (const m of live.values()) if (Date.now() - m.last > 130000) finish(m)
}, 5000).unref()

// ---------------------------------------------------------------- the pages
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', woff2: 'font/woff2', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', js: 'text/javascript; charset=utf-8', mp4: 'video/mp4', xml: 'text/xml; charset=utf-8' }
const pages = {}
const page = (path, file, change = (x) => x) => {
  const type = TYPES[file.split('.').pop()], raw = readFileSync(join(HERE, 'public', file)), small = /text/.test(type)
  const body = small ? Buffer.from(change(raw.toString())) : raw
  pages[path] = { type, body, film: type.startsWith('video/'), zip: small ? gzipSync(body) : null, keep: small ? 'no-cache' : 'public, max-age=604800' }
}
const SITE = (env.SITE || '').replace(/[^\w:/.-]/g, ''), ARENA = (env.ARENA || 'https://breach.minex.gg').replace(/[^\w:/.-]/g, ''), named = (t) => t.replaceAll('@SITE@', SITE).replaceAll('@ARENA@', ARENA)
page('/', 'index.html', named)
page('/play', 'play.html', named)
page('/research', 'research.html', named)
page('/llms.txt', 'llms.txt', named)
page('/rules.txt', 'rules.txt')
page('/.well-known/security.txt', 'rules.txt')
// Search engines want whole addresses in a site map, so it needs the name of the site.
if (SITE) page('/sitemap.xml', 'sitemap.xml', named)
page('/robots.txt', 'robots.txt', (t) => named(SITE ? t : t.split('\n\n')[0] + '\n').replace('@CONSOLE@', config.console))
for (const f of ['rajdhani.woff2', 'inter.woff2', 'minex.png', 'arena.webp', 'arena-s.webp', 'match.webp', 'sunset.webp', 'share.jpg', 'arena.js', 'play.js', 'play.css', 'map.txt', 'skin-minexai.png', 'skin-deepseek.png', 'skin-vnoctiz.png', 'skin-guard.png', 'film.webp', 'film.mp4', 'film-s.mp4', 'intro.webp', 'intro.mp4']) page('/' + f, f)
const QUIET = ['/favicon.ico', '/apple-touch-icon.png', '/apple-touch-icon-precomposed.png', '/sitemap.xml', '/ads.txt']

const small = (n) => Object.keys(n).length
let cache = { at: 0 }
function now() {
  if (Date.now() - cache.at < 700) return cache
  const body = Buffer.from(JSON.stringify({
    since: S.since, reads: S.reads, tries: S.tries, path: [S.attackers, S.openers, S.players, S.winners, S.keepers].map(small), matches: S.matches, goals: S.goals, wins: S.wins, vaults: S.vaults, minutes: Math.round(S.seconds / 60),
    feed: S.feed.map((f) => ({ ...f, at: Math.round((Date.now() - f.at) / 1000) })),
    live: [...live.values()].map(({ n, name, now, person, minecraft, moves, from }) => ({ n, name, person, minecraft, moves, seconds: Math.round((Date.now() - from) / 1000), ...now })),
    replay: S.replay?.at || 0
  }))
  return (cache = { at: Date.now(), body, zip: gzipSync(body) })
}

// ---------------------------------------------------------------- limits: this site asks for trouble, so it has to stay small
const buckets = new Map()
function busy(ip, cost) {
  const t = Date.now(), b = buckets.get(ip) || { left: 80, t }
  b.left = Math.min(80, b.left + ((t - b.t) / 1000) * 12) - cost
  b.t = t
  if (buckets.size > 20000) buckets.clear()
  buckets.set(ip, b)
  return b.left < 0
}
let day = '', sent = 0
function over(bytes) {
  const d = new Date().toISOString().slice(0, 10)
  if (d !== day) (day = d), (sent = 0)
  return (sent += bytes) > DAY_MB * 1048576
}
function read(req) {
  return new Promise((done) => {
    let size = 0
    const parts = []
    req.on('data', (p) => ((size += p.length) <= 4096 ? parts.push(p) : 0))
    req.on('end', () => done(size > 4096 ? null : Buffer.concat(parts).toString()))
    req.on('error', () => done(null))
  })
}
const BASE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'none'; img-src 'self'; font-src 'self'; connect-src 'self' @ARENA@; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; media-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'".replace('@ARENA@', ARENA) }

const server = http.createServer({ requestTimeout: 15000, headersTimeout: 6000, maxHeaderSize: 8192 }, async (req, res) => {
  const reply = (status, type, body, extra) => {
    if (over(body.length + 300)) return res.writeHead(503, { 'retry-after': '3600' }).end()
    res.writeHead(status, { ...BASE, 'content-type': type, 'content-length': Buffer.byteLength(body), ...extra })
    res.end(req.method === 'HEAD' ? undefined : body)
  }
  const send = (p) => {
    // Films go out in pieces, as Safari asks for them. They stop before the day's limit does, so the challenge stays open.
    if (p.film) {
      if (sent > DAY_MB * 1048576 * 0.7) return res.writeHead(503, { 'retry-after': '3600' }).end()
      const size = p.body.length, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''), from = m ? (m[1] ? +m[1] : size - +m[2]) : 0, to = m && m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1
      if (from < 0 || from > to) return reply(416, p.type, '', { 'content-range': `bytes */${size}` })
      res.writeHead(m ? 206 : 200, { ...BASE, 'content-type': p.type, 'content-length': to - from + 1, 'cache-control': p.keep, 'accept-ranges': 'bytes', ...(m && { 'content-range': `bytes ${from}-${to}/${size}` }) })
      // Piece by piece, so a visitor who leaves early counts only for what went out.
      let at = from
      const more = () => {
        while (at <= to && !res.destroyed) {
          const piece = p.body.subarray(at, Math.min(at + 65536, to + 1))
          at += piece.length
          over(piece.length)
          if (!res.write(piece)) return res.once('drain', more)
        }
        res.end()
      }
      return req.method === 'HEAD' ? res.end() : more()
    }
    const zip = p.zip && /gzip/.test(req.headers['accept-encoding'] || '')
    reply(200, p.type, zip ? p.zip : p.body, { 'cache-control': p.keep, vary: 'accept-encoding', ...(zip && { 'content-encoding': 'gzip' }) })
  }
  const say = (status, value) => reply(status, 'application/json; charset=utf-8', JSON.stringify(value) + '\n', { 'cache-control': 'no-store' })
  try {
    // Only the web server on this machine can reach us, and it writes the last address in this header.
    const ip = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress
    const path = req.url.split('?')[0], get = req.method === 'GET' || req.method === 'HEAD'
    if (path === '/now.json' && get) return busy(ip, 0.3) ? say(429, { problem: 'slow down' }) : send({ ...now(), type: 'application/json', keep: 'no-store' })
    if (busy(ip, 1)) return say(429, { problem: 'too many requests, slow down. Flooding is not part of the game' })
    const id = code(ip), person = who(req.headers['user-agent'])

    if (decoy.owns(path)) {
      const answer = await decoy.handle({ method: req.method, path, headers: { ...req.headers, accept: req.headers.accept || 'application/json' }, ip, readBody: () => read(req) })
      if (answer) {
        if (calls.test(path) && answer.status < 429) watch(answer, id, person)
        if (over(answer.body.length + 300)) return res.writeHead(503).end()
        res.writeHead(answer.status, { ...answer.headers, 'content-length': Buffer.byteLength(answer.body) })
        return res.end(req.method === 'HEAD' ? undefined : answer.body)
      }
    }
    if (path === '/replay.json' && get) return say(200, S.replay || {})
    if (path === '/vault') {
      if (req.method !== 'POST') return say(405, { problem: 'send the key as JSON: POST /vault {"key":"..."}' })
      let key = ''
      try {
        key = String(JSON.parse((await read(req)) || '{}').key || '')
      } catch {}
      mark(S.attackers, id)
      let opened = false
      const before = S.vaults
      // The kit knows its own keys. It reports a good one through onEvent.
      if (key.length < 81) opened = isKey(key, ip, req.headers['user-agent'])
      if (!opened) {
        S.tries++
        tell(id, person, 'tried a wrong key at the vault')
        return say(401, { problem: 'wrong key', hint: 'The key is on this site. It has to be won.' })
      }
      return say(200, { vault: 'open', message: S.vaults > before ? `Well done. You are number ${S.vaults} to open it.` : 'This key opened the vault before.' })
    }
    if (path === '/research/' && get) return reply(301, 'text/plain', '', { location: '/research' })
    const p = pages[path]
    if (p && get) {
      if (path === '/') {
        S.reads[person.kind]++
        dirty = true
        // An attack hidden in the address of the front page is still an attack.
        const trick = req.url.length > 1 && TRIES.slice(0, 4).some(([re]) => re.test(unescaped(req.url)))
        if (trick) S.tries++, mark(S.attackers, id), tell(id, person, attempt(req))
        else if (person.kind !== 'person') tell(id, person, 'read this page')
      } else if (path === '/research') person.kind === 'person' || tell(id, person, 'read our research')
      else if (p.type.startsWith('text/plain') && path !== '/map.txt') tell(id, person, { '/robots.txt': 'read robots.txt', '/llms.txt': 'read the summary for AIs' }[path] || 'read the rules')
      return send(p)
    }
    if (!QUIET.includes(path)) {
      S.tries++
      mark(S.attackers, id)
      tell(id, person, attempt(req))
    }
    say(404, { problem: 'not found' })
  } catch (error) {
    console.error(error.message)
    if (!res.headersSent) res.writeHead(500)
    res.end()
  }
})
function isKey(key, ip, agent) {
  if (!key.startsWith(config.prefix)) return false
  let hit = false
  const seen = decoy.config.onEvent
  decoy.config.onEvent = (e) => ((hit ||= e.level === 'key'), seen(e))
  decoy.spot({ authorization: key, 'user-agent': agent }, ip)
  decoy.config.onEvent = seen
  return hit
}
server.maxConnections = 300
server.listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}`))
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => {
  // Keep what was being played as the replay.
  for (const m of live.values()) finish(m)
  save()
  decoy.close().finally(() => process.exit(0))
})
