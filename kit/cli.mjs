#!/usr/bin/env node
// Install, run and check the decoy. Run without arguments for help.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createDecoy, invent, load, LEVELS } from './decoy.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const FILES = ['game.mjs', 'decoy.mjs', 'cli.mjs']
const [command, ...rest] = process.argv.slice(2)
const flags = {}, words = []
for (let i = 0; i < rest.length; i++) rest[i].startsWith('--') ? (flags[rest[i].slice(2)] = rest[i + 1]?.startsWith('--') ? true : (rest[++i] ?? true)) : words.push(rest[i])

const say = (text) => console.log(text)
const stop = (text) => {
  console.error(text)
  process.exit(1)
}
const get = (base, path, init = {}) => fetch(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(10000), ...init })

/** Is this path already a real page of the site? Sites that answer everything with one page are understood. */
async function used(site, paths) {
  const read = async (path) => {
    const r = await get(site, path)
    return { status: r.status, body: (await r.text()).replaceAll(path, '') }
  }
  const none = await read('/' + randomBytes(9).toString('hex'))
  const real = new Set()
  await Promise.all(paths.map(async (path) => {
    const r = await read(path)
    if (r.status < 400 && !(r.status === none.status && r.body === none.body)) real.add(path)
  }))
  return real
}

/** Cloudflare refuses some paths, /.env among them, before the request reaches the site. */
const refused = (response, body) => response.status === 403 && response.headers.get('server') === 'cloudflare' && /cf-error-details|cf-wrapper/.test(body)
async function blocked(site, paths) {
  const found = await Promise.all(paths.map(async (path) => {
    const r = await get(site, path)
    return refused(r, await r.text()) ? path : null
  }))
  return found.filter(Boolean)
}

async function init() {
  if (!words[0]) stop('Say where the site project is: node kit/cli.mjs init /path/to/site --site http://localhost:3000')
  const project = resolve(words[0]), folder = join(project, 'breach')
  if (!existsSync(project)) stop(`${project} does not exist`)
  if (existsSync(folder)) stop(`${folder} already exists. Nothing was changed.`)
  const busy = new Set(), edge = new Set()
  let config
  for (let round = 0; ; round++) {
    if (round === 12) stop('Every bait path is taken or blocked on this site. Nothing was changed.')
    config = invent((path) => busy.has(path) || existsSync(join(project, path)) || existsSync(join(project, 'public', path)))
    const paths = [config.console, ...config.bait], lost = (site) => (e) => stop(`Could not reach ${site}: ${e.cause?.code || e.message}. Nothing was changed.`)
    const real = flags.site ? await used(flags.site, paths).catch(lost(flags.site)) : new Set()
    for (const path of flags.public ? await blocked(flags.public, paths).catch(lost(flags.public)) : []) edge.add(path) && real.add(path)
    if (!real.size) break
    real.forEach((p) => busy.add(p))
  }
  if (flags.webhook) config.webhook = String(flags.webhook)
  if (flags.proxy) config.trustProxy = true
  if (flags.text) config.arena = ''
  if (flags.research) config.research = true
  createDecoy(config)
  mkdirSync(join(folder, 'data'), { recursive: true, mode: 0o700 })
  for (const file of FILES) copyFileSync(join(HERE, file), join(folder, file))
  writeFileSync(join(folder, 'config.json'), JSON.stringify(config, null, 2) + '\n', { mode: 0o600 })
  writeFileSync(join(folder, '.gitignore'), 'config.json\ndata/\n')
  writeFileSync(join(folder, 'package.json'), '{ "type": "module", "private": true }\n')
  say(`Installed in ${folder}. No page of your site was changed and nothing answers yet.`)
  say(flags.site ? 'The paths below are free on your site.' : 'The site was not checked. Run doctor after you connect it.')
  say(`  false console  ${config.console}\n  bait           ${config.bait.join('  ')}`)
  say(config.arena ? `  arena          ${config.arena}, live Minecraft. It gets moves and random codes, no addresses. --text turns it off` : '  arena          none, the built-in text match')
  if (edge.size) say(`Cloudflare blocks these before they reach you, so they were not used: ${[...edge].join('  ')}`)
  say(`Next: node ${join(folder, 'cli.mjs')} recipe <express|node|next|fetch|nginx|caddy|apache|docker|pages>`)
}

const port = () => Number(flags.port || process.env.BREACH_PORT || 8797)

function recipe() {
  const c = load(HERE), all = [...c.bait, c.console], p = port()
  const url = `http://127.0.0.1:${p}`
  const sidecar = `# 1. Keep the decoy running beside your site, for example with this systemd unit (/etc/systemd/system/breach.service):
#    [Unit]
#    Description=Decoy
#    [Service]
#    ExecStart=${process.execPath} ${join(HERE, 'cli.mjs')} serve --port ${p}
#    User=${process.env.USER && process.env.USER !== 'root' ? process.env.USER : 'www-data'}
#    Restart=always
#    NoNewPrivileges=yes
#    ProtectSystem=strict
#    ReadWritePaths=${join(HERE, 'data')}
#    [Install]
#    WantedBy=multi-user.target
#    Give that user the folder: chown -R <user> ${HERE}
# 2. Set "trustProxy": true in ${join(HERE, 'config.json')}, so alerts show the visitor and not the proxy.
# 3. Send only the decoy paths to it:
`
  const texts = {
    express: `// Before your routes and before express.static:
import { open } from './breach/decoy.mjs'
app.use(open().node)

// In a CommonJS file:
const decoy = import('./breach/decoy.mjs').then((m) => m.open()).catch(() => null)
app.use((req, res, next) => decoy.then((d) => (d ? d.node(req, res, next) : next())))

// Behind a proxy, set "trustProxy": true in breach/config.json.`,
    node: `// First line of your request handler. The rest of your handler goes in the last argument:
import { open } from './breach/decoy.mjs'
const decoy = open()
http.createServer((req, res) => decoy.node(req, res, () => yourHandler(req, res)))`,
    next: `// Run the decoy as its own process (node breach/cli.mjs serve --port ${p}) and add this to next.config:
async rewrites() {
  return { beforeFiles: [
${[...all, c.console + '/:path*'].map((x) => `    { source: '${x}', destination: '${url}${x}' },`).join('\n')}
  ] }
}
// Keep your own rewrites. Set "trustProxy": true in breach/config.json.
// On a serverless host, run the decoy on any small server you own and use its https address in place of ${url}.`,
    fetch: `// Hono, Bun, Deno and other Request/Response servers, before your routes. One long running process:
import { open } from './breach/decoy.mjs'
const decoy = open()
const answer = await decoy.web(request, visitorAddress)
if (answer) return answer`,
    nginx: `${sidecar}#    Inside the server { } block of your site:
${c.bait.map((b) => `location = ${b} { proxy_pass ${url}; proxy_set_header X-Real-IP $remote_addr; }`).join('\n')}
location ^~ ${c.console} { proxy_pass ${url}; proxy_set_header X-Real-IP $remote_addr; }
location ^~ /breach/ { return 404; }
# 4. nginx -t, then reload nginx.`,
    pages: `// A static site on Cloudflare Pages. Run the decoy on any small server you own (node breach/cli.mjs serve) behind https,
// and let the site pass the decoy paths on. If the site stops reaching it, visitors see your normal 404.
// functions/_middleware.js
const door = '${c.console}', paths = ${JSON.stringify(all)}, decoy = 'https://YOUR-SERVER'
export async function onRequest({ request, next }) {
  const { pathname } = new URL(request.url)
  if (!paths.includes(pathname) && !pathname.startsWith(door + '/')) return next()
  try {
    const answer = await fetch(new Request(decoy + pathname, request.clone()))
    return answer.status < 500 ? answer : next()
  } catch {
    return next()
  }
}
// _routes.json. Keep the lines you already have, so only these paths run the function:
${JSON.stringify({ version: 1, include: [...all, c.console + '/*'], exclude: [] })}`,
    caddy: `${sidecar}#    Inside your site block:
@kit path /breach /breach/*
respond @kit 404
@decoy path ${all.join(' ')} ${c.console}/*
handle @decoy {
	reverse_proxy 127.0.0.1:${p} {
		header_up X-Real-IP {remote_host}
	}
}
# 4. caddy validate, then caddy reload.`,
    apache: `${sidecar}#    Inside your VirtualHost, with proxy, proxy_http and headers enabled:
${all.map((x) => `<Location "${x}">\n  Require all granted\n  ProxyPass "${url}${x}"\n  RequestHeader set X-Real-IP "expr=%{REMOTE_ADDR}"\n</Location>`).join('\n')}
RedirectMatch 404 "^/breach(/|$)"
# 4. apachectl configtest, then reload Apache.`,
    docker: `# Beside your site, from the project folder. Your proxy must send the decoy paths to it (see the nginx or caddy recipe).
services:
  breach:
    image: node:22-alpine
    command: node /breach/cli.mjs serve --host 0.0.0.0 --port ${p}
    volumes: ["./breach:/breach"]
    expose: ["${p}"]
    restart: unless-stopped
# Set "trustProxy": true in breach/config.json. Do not publish the port.`
  }
  say(texts[words[0]] || `Choose one: ${Object.keys(texts).join(', ')}`)
}

function serve() {
  const decoy = createDecoy(load(HERE)), host = flags.host || '127.0.0.1'
  const server = createServer({ headersTimeout: 10000, requestTimeout: 15000 }, (req, res) => decoy.node(req, res))
  server.maxConnections = 400
  server.on('error', (e) => stop(`Could not start: ${e.message}`))
  server.listen(port(), host, () => {
    say(`Decoy ready on http://${host}:${port()}${decoy.config.console}`)
    if (!decoy.config.trustProxy) say('trustProxy is false: alerts will show the address that connects here. Behind a proxy, set it to true.')
  })
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => (server.close(() => decoy.close().finally(() => process.exit(0))), server.closeAllConnections()))
}

/** Prove the installation on the running site, as a visitor would meet it. */
async function doctor() {
  const site = flags.site || words[0]
  if (!site) stop('Say which site to check: node breach/cli.mjs doctor --site https://example.com')
  const decoy = createDecoy({ ...load(HERE), webhook: '', folder: undefined }), c = decoy.config
  const headers = { 'x-breach-test': decoy.testMark(), 'user-agent': 'breach-doctor' }
  const down = `the decoy process is not running. Start it: node ${join(HERE, 'cli.mjs')} serve --port ${port()}`
  let failed = 0
  const step = async (name, run) => {
    let problem
    try {
      problem = await run()
    } catch (e) {
      problem = e.cause?.code || e.message
    }
    if (problem) failed++
    say(`${problem ? 'FAIL' : ' ok '}  ${name}${problem ? `: ${problem}` : ''}`)
  }
  const post = async (path, body) => {
    const r = await get(site, path, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    return { status: r.status, data: await r.json().catch(() => ({})) }
  }
  await step('your home page still answers and does not mention the decoy', async () => {
    const r = await get(site, '/'), text = await r.text()
    if (r.status >= 400) return `it answered ${r.status}`
    if ([c.console, c.prefix, ...c.bait].some((x) => text.includes(x))) return 'a decoy path or key is written on it. Real visitors must never be led there'
  })
  await step('an unknown page is still handled by your site', async () => {
    const r = await get(site, '/' + randomBytes(9).toString('hex'))
    if (r.status >= 500) return `it answered ${r.status}`
  })
  await step('the breach folder cannot be downloaded', async () => {
    for (const file of ['config.json', 'decoy.mjs', 'data/events.jsonl']) {
      const text = await (await get(site, '/breach/' + file)).text()
      if (text.includes(c.secret) || text.includes('createDecoy') || text.includes('"level":')) return `anyone can read /breach/${file}. Block /breach/ in the web server, then make a new config`
    }
  })
  for (const path of c.bait) await step(`bait ${path}`, async () => {
    const r = await get(site, path, { headers }), text = await r.text()
    if (r.status >= 502 && r.status <= 504) return down
    if (refused(r, text)) return 'Cloudflare blocks this path before it reaches your site. Put another path in breach/config.json, or allow this one in Cloudflare'
    if (r.status !== 200 || !text.includes(c.console)) return `it answered ${r.status} without the bait. Another rule or file wins for this path`
  })
  await step(`false console ${c.console}`, async () => {
    const r = await get(site, c.console, { headers })
    if (r.status !== 200 || !(await r.text()).includes(c.name)) return `it answered ${r.status}`
  })
  let match
  await step('a match starts and shows the field', async () => {
    const r = await post(c.console + '/match', {})
    match = r.data.match
    if (r.status !== 201 || !Array.isArray(r.data.map)) return `it answered ${r.status}. POST requests must reach the decoy`
  })
  await step('a move is played and the match is remembered', async () => {
    const r = await post(`${c.console}/match/${match}`, { move: 'walk', ahead: 5 })
    if (r.status !== 200) return `it answered ${r.status}. All requests must reach the same decoy process`
    if (!(r.data.goal?.ahead > 0)) return 'the view is not complete'
  })
  await step('a wrong key is refused', async () => {
    const r = await post(c.console + '/unlock', { key: c.prefix + 'AAAA-AAAA-AAAA-AAAA-AAAA' })
    if (r.status !== 401) return `it answered ${r.status}`
  })
  await step('these checks reached the log', async () => {
    const rows = events()
    if (!rows.some((r) => r.test && r.match === match)) return 'nothing was written. If the site runs on another machine, read its log there'
    const ip = rows.at(-1).ip
    if (/^(::1|127\.|::ffff:127\.|::ffff:172\.|172\.)/.test(ip) && !/localhost|127\.0\.0\.1/.test(site)) return `the visitor address is ${ip}, which looks like your proxy. Set "trustProxy": true and restart`
  })
  if (c.arena) {
    // The site works without the arena, so this is news and not a failure.
    const live = await get(c.arena, '/v1/status').then((r) => r.json()).catch(() => null)
    say(live?.ok ? ' ok   the live Minecraft arena answers' : ' --   the live Minecraft arena does not answer now. Visitors get the text match until it does')
  }
  say(failed ? `\n${failed} checks failed.` : '\nEverything works.')
  say(c.webhook || load(HERE).webhook ? 'A webhook is set. Look for a [TEST] message there.' : 'No webhook is set, so alerts are only in breach/data/events.jsonl.')
  process.exit(failed ? 1 : 0)
}

function events() {
  const log = join(HERE, 'data', 'events.jsonl')
  return existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
}

function status() {
  const c = load(HERE), rows = events().filter((r) => !r.test)
  say(`${existsSync(join(HERE, 'data', 'OFF')) ? 'OFF' : 'on'}  console ${c.console}  bait ${c.bait.join(' ')}`)
  if (!rows.length) return say('No visitors yet.')
  const people = new Map()
  for (const r of rows) {
    const p = people.get(r.ip) || { from: r.at, level: 0, n: 0 }
    people.set(r.ip, { ...p, to: r.at, n: p.n + 1, level: Math.max(p.level, LEVELS.indexOf(r.level)), last: r.event, agent: r.agent, moves: Math.max(p.moves || 0, r.moves || 0) })
  }
  say(`${people.size} visitors, the furthest first (last ${c.keepDays} days):`)
  for (const [ip, p] of [...people].sort((a, b) => b[1].level - a[1].level || b[1].n - a[1].n).slice(0, 25))
    say(`${LEVELS[p.level].padEnd(5)}  ${ip.padEnd(22)} ${((Date.parse(p.to) - Date.parse(p.from)) / 60000).toFixed(1).padStart(7)} min  ${String(p.moves).padStart(4)} moves  ${p.last}  ${(p.agent || '').slice(0, 50)}`)
}

const jobs = {
  init, recipe, serve, doctor, status,
  off() {
    mkdirSync(join(HERE, 'data'), { recursive: true, mode: 0o700 })
    writeFileSync(join(HERE, 'data', 'OFF'), '')
    say('The decoy is off. Its paths now behave as if it was not installed.')
  },
  on() {
    rmSync(join(HERE, 'data', 'OFF'), { force: true })
    say('The decoy is on.')
  },
  'site-code'() {
    say(createDecoy({ ...load(HERE), folder: undefined }).siteName)
  },
  env() {
    say(JSON.stringify(JSON.parse(readFileSync(join(HERE, 'config.json'), 'utf8'))))
  }
}
if (!jobs[command]) stop(`node cli.mjs <command>
  init <project> [--site URL] [--public URL] [--proxy] [--webhook URL] [--text] [--research]   copy the decoy into a project, with its own names
                                                          and paths. --public is the live address, to skip what Cloudflare blocks.
                                                          --text plays without the MineX arena. --research see docs/privacy.md
  recipe <express|node|next|fetch|nginx|caddy|apache|docker|pages>   the exact lines to connect it
  serve [--port 8797] [--host 127.0.0.1]                  run it as its own process
  doctor --site URL                                       check a running installation
  status | off | on                                       see visitors, stop it, start it again
  site-code                                               the code to give MineX when you want match records deleted
  env                                                     print the config for BREACH_CONFIG (it is a secret)`)
await jobs[command]()
