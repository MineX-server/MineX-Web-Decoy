// node --test kit/test.mjs
import assert from 'node:assert/strict'
import { spawnSync, spawn } from 'node:child_process'
import { mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { check, createDecoy, invent, open } from './decoy.mjs'
import { Match } from './game.mjs'

const CLI = fileURLToPath(new URL('./cli.mjs', import.meta.url))
const listen = (handler) => new Promise((done) => {
  const s = createServer(handler)
  s.listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${s.address().port}`, close: () => (s.closeAllConnections(), s.close()) }))
})
// Tests never touch the real arena: its few fields are for visitors.
const fast = (more) => ({ ...invent(), pace: 0, arena: '', onEvent() {}, ...more })

/** A plain player that uses only what the view says. */
export function choose(v) {
  const r = v.rival, ahead = v.goal.ahead, free = parseInt(v.free.ahead)
  if (r.distance <= 3) return { move: 'hit' }
  if (r.distance < 20 && v.arrow === 'ready') return { move: 'shoot' }
  if (/break them/.test(v.free.ahead) && free < 3) return { move: 'break', ahead: free + 1 }
  if (ahead > 8.5) return { move: 'walk', ahead: Math.min(12, ahead - 8.1), right: 0 }
  if (ahead > 0.6 && v.goal.right > -5) return { move: 'walk', ahead: 0, right: -5.6 - v.goal.right + 11.2 }
  if (ahead > 0.6) return { move: 'walk', ahead }
  return { move: 'walk', ahead: 0, right: v.goal.right }
}

test('the match can be won and lost, and never breaks', () => {
  let won = 0, lost = 0
  for (let seed = 1; seed <= 200; seed++) {
    const m = new Match(seed, 3)
    for (let i = 0; i < 600 && !m.over(); i++) {
      const c = choose(m.view())
      m.play(c.move, c.ahead, c.right)
      assert.ok(m.me.hp > 0 && m.me.hp <= 20 && Number.isFinite(m.me.x + m.me.z + m.foe.x + m.foe.z))
    }
    m.score[0] >= 3 ? won++ : m.score[1] >= 3 && lost++
  }
  assert.equal(won + lost, 200, 'a match got stuck')
  assert.ok(won > 100, `won ${won}`)
  const idle = new Match(1, 2)
  for (let i = 0; i < 400 && !idle.over(); i++) idle.play('wait')
  assert.equal(idle.score[1], 2)
  console.log(`# simple player: ${won} won, ${lost} lost of 200`)
})

test('odd moves are refused in plain words and cost nothing', () => {
  const m = new Match(3, 3)
  for (const args of [['fly'], ['walk'], ['walk', 'x'], ['walk', 99], ['walk', NaN, 1], ['place', 2, 0], ['break', 1, 0], ['hit'], ['constructor'], [null]])
    assert.equal(typeof m.play(...args), 'string', String(args))
  assert.deepEqual(m.score, [0, 0])
  assert.equal(m.view().map.length, 19)
})

test('the map tells the truth: floor holds you, void does not', () => {
  for (let seed = 1; seed < 60; seed++) {
    const m = new Match(seed, 3)
    m.foe.out = 1e9
    m.play('walk', m.map.land + 3, 0)
    const row = m.view().map[13]
    assert.match(row, /^ {2}1 \| ~ ~ ~ ~ ~ ~ \. ~/)
    m.play('walk', 0, 1)
    assert.match(m.news.join(), /fell/)
  }
})

test('every install has its own names and only owns its own paths', () => {
  const a = invent(), b = invent()
  assert.notEqual(a.secret, b.secret)
  assert.notEqual(a.console, b.console)
  const d = createDecoy(a)
  for (const p of ['/', '/index.html', '/api/users', a.console + 'x', a.bait[0] + '/x', '//' + a.console]) assert.equal(d.owns(p), false, p)
  assert.throws(() => check({ ...a, console: '/' }), /console/)
  assert.throws(() => check({ ...a, bait: ['/'] }), /bait/)
  assert.throws(() => check({ ...a, webhook: 'http://x' }), /https/)
  assert.throws(() => invent(() => true), /free path/)
})

test('from bait to key over HTTP, and the site stays as it was', async () => {
  const events = [], d = createDecoy(fast({ goals: 2, onEvent: (e) => events.push(e) })), c = d.config
  const site = await listen((req, res) => d.node(req, res, () => {
    let body = ''
    req.on('data', (x) => (body += x)).on('end', () => res.end(`shop ${req.method} ${req.url} ${body}`))
  }))
  const ask = async (path, body, headers) => {
    const r = await fetch(site.url + path, { method: body === undefined ? 'GET' : 'POST', body: body && JSON.stringify(body), headers })
    return { status: r.status, text: await r.text() }
  }
  try {
    assert.equal((await ask('/')).text, 'shop GET / ')
    assert.equal((await ask('/cart', { a: 1 })).text, 'shop POST /cart {"a":1}')
    assert.equal(events.length, 0)
    assert.match((await ask(c.bait[0])).text, new RegExp(c.console))
    assert.match((await ask(c.console)).text, /Locked/)
    assert.equal(JSON.parse((await ask(c.console, undefined, { accept: 'application/json' })).text).status, 'locked')
    let key
    for (let tries = 0; tries < 12 && !key; tries++) {
      const first = JSON.parse((await ask(c.console + '/match', {})).text)
      assert.match(first.admin_key, /\*{4}-\*{4}-\*{4}-\*{4}-\*{4}$/)
      let v = first
      for (let i = 0; i < 80 && !v.result; i++) v = JSON.parse((await ask(`${c.console}/match/${first.match}`, choose(v))).text)
      if (v.problem) break
      if (v.score?.you === 2) key = v.admin_key
    }
    assert.ok(key && !key.includes('*'), 'no key was won')
    assert.equal((await ask(c.console + '/unlock', { key: key.slice(0, -1) + (key.endsWith('A') ? 'B' : 'A') })).status, 401)
    assert.equal((await ask(c.console + '/unlock', { key })).status, 202)
    assert.equal((await ask('/api/admin', undefined, { authorization: 'Bearer ' + key })).text, 'shop GET /api/admin ')
    const used = events.filter((e) => e.level === 'key')
    assert.equal(used.length, 2)
    assert.match(used[1].event, /real site/)
    assert.equal(used[0].match, used[1].match)
    assert.equal(events.filter((e) => e.event === 'scored a goal').length > 0, true)
    assert.equal(events.filter((e) => /^won/.test(e.event)).length, 1)
    assert.ok(events.filter((e) => /^lost/.test(e.event)).every((e) => e.score.endsWith('-2')))
    assert.ok(!JSON.stringify(events).includes(key), 'the key must not be in the log')
  } finally {
    site.close()
  }
})

test('bad and hostile requests get a clean answer', async () => {
  const d = createDecoy(fast()), c = d.config
  const site = await listen((req, res) => d.node(req, res))
  const post = (path, body) => fetch(site.url + path, { method: 'POST', body }).then((r) => r.status)
  try {
    const { match } = await (await fetch(site.url + c.console + '/match', { method: 'POST' })).json()
    const path = `${c.console}/match/${match}`
    assert.equal(await post(path, 'no json'), 400)
    assert.equal(await post(path, 'null'), 400)
    assert.equal(await post(path, '[]'), 400)
    assert.equal(await post(path, 'x'.repeat(5000)), 413)
    assert.equal(await post(path, '{"move":"__proto__"}'), 400)
    assert.equal(await post(path, '{"move":"walk","ahead":1e309}'), 400)
    assert.equal(await post(c.console + '/match/AAAAAAAA', '{}'), 404)
    assert.equal(await post(c.console + '/unlock', '{"key":["x"]}'), 401)
    assert.equal(await post(c.bait[0], '{}'), 405)
    assert.equal((await fetch(site.url + c.console + '/../../etc/passwd')).status, 404)
    let last
    for (let i = 0; i < 95; i++) last = (await fetch(site.url + c.bait[0])).status
    assert.equal(last, 429)
  } finally {
    site.close()
  }
})

test('one visitor cannot fill the memory, and moves do not overlap', async () => {
  const d = createDecoy({ ...invent(), pace: 0.2, arena: '' }), c = d.config
  const call = (path, body, ip = '1.1.1.1') => d.handle({ method: 'POST', path, ip, readBody: async () => JSON.stringify(body) })
  const ids = []
  for (let i = 0; i < 6; i++) ids.push(JSON.parse((await call(c.console + '/match', {})).body).match)
  assert.equal((await call(`${c.console}/match/${ids[0]}`, { move: 'wait' })).status, 404)
  const both = await Promise.all([1, 2].map(() => call(`${c.console}/match/${ids[5]}`, { move: 'wait' })))
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 429])
})

test('the address comes from the proxy only when asked', async () => {
  for (const [trustProxy, want] of [[false, /127\.0\.0\.1/], [true, /^9\.9\.9\.9$/]]) {
    const seen = [], d = createDecoy(fast({ trustProxy, onEvent: (e) => seen.push(e.ip) }))
    const site = await listen((req, res) => d.node(req, res))
    await fetch(site.url + d.config.bait[0], { headers: { 'x-forwarded-for': '6.6.6.6, 9.9.9.9' } })
    site.close()
    assert.match(seen[0], want)
  }
})

test('a visitor cannot ping people or forge lines through its name', async () => {
  const seen = [], calls = [], real = globalThis.fetch
  globalThis.fetch = async (url, init) => (calls.push(JSON.parse(init.body)), new Response('ok'))
  try {
    const d = createDecoy(fast({ webhook: 'https://hook.test/x', onEvent: (e) => seen.push(e) }))
    for (let i = 0; i < 3; i++) await d.handle({ method: 'GET', path: d.config.console, ip: '1.2.3.4', headers: { 'user-agent': '@everyone <!channel> [x](http://y)\u001b[31m\n' + 'z'.repeat(900) } })
    await d.handle({ method: 'GET', path: d.config.bait[0], ip: '1.2.3.4' })
  } finally {
    globalThis.fetch = real
  }
  assert.equal(calls.length, 1, 'one message per visitor and level')
  assert.ok(!/[@<>\[\]\n\u001b]/.test(calls[0].content), calls[0].content)
  assert.deepEqual(calls[0].allowed_mentions, { parse: [] })
  assert.ok(seen[0].agent.length <= 200 && !/[\n\u001b]/.test(seen[0].agent))
})

test('Request and Response servers work too', async () => {
  const d = createDecoy(fast()), c = d.config
  assert.equal(await d.web(new Request('http://x/')), null)
  const r = await d.web(new Request('http://x' + c.console + '/match', { method: 'POST' }))
  assert.equal(r.status, 201)
  assert.ok((await r.json()).map)
})

test('install, connect, doctor, off, on', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'my site ')), run = (...a) => new Promise((done) => {
    const p = spawn(process.execPath, a), out = []
    p.stdout.on('data', (x) => out.push(x))
    p.stderr.on('data', (x) => out.push(x))
    p.on('close', (code) => done({ code, out: Buffer.concat(out).toString() }))
  })
  let decoy
  const site = await listen((req, res) => (decoy ? decoy.node(req, res, () => page(req, res)) : page(req, res)))
  // This site answers every address with its page, as many single page apps do, and has one real file at a bait path.
  const page = (req, res) => res.end(req.url === '/.env' ? 'a real file' : 'home')
  try {
    const made = await run(CLI, 'init', dir, '--text', '--site', site.url)
    assert.equal(made.code, 0, made.out)
    const folder = join(dir, 'breach'), config = JSON.parse(readFileSync(join(folder, 'config.json')))
    assert.ok(!config.bait.includes('/.env'), 'a real path was taken')
    assert.equal(statSync(join(folder, 'config.json')).mode & 0o777, 0o600)
    assert.equal((await run(CLI, 'init', dir)).code, 1)
    const cli = join(folder, 'cli.mjs')
    assert.equal((await run(cli, 'doctor', '--site', site.url)).code, 1, 'doctor must fail before it is connected')
    for (const kind of ['express', 'node', 'next', 'fetch', 'nginx', 'caddy', 'apache', 'docker', 'pages']) assert.ok((await run(cli, 'recipe', kind)).out.length > 200, kind)
    decoy = createDecoy({ ...config, folder })
    const ok = await run(cli, 'doctor', '--site', site.url)
    assert.equal(ok.code, 0, ok.out)
    assert.match((await run(cli, 'status')).out, /No visitors yet/)
    await fetch(site.url + config.console)
    assert.match((await run(cli, 'status')).out, /1 visitors/)
    await run(cli, 'off')
    assert.equal(await (await fetch(site.url + config.console)).text(), 'home')
    await run(cli, 'on')
    assert.match(await (await fetch(site.url + config.console)).text(), /Locked/)
    const alone = await run('--input-type=module', '-e', `const m = await import(${JSON.stringify(new URL('file://' + folder.replaceAll(' ', '%20') + '/decoy.mjs').href)}); console.log(m.open().config.console)`)
    assert.equal(alone.out.trim(), config.console, 'the folder has a space in its name')
    const none = await run(CLI, 'init', dir + '/nowhere')
    assert.equal(none.code, 1)
  } finally {
    site.close()
    rmSync(dir, { recursive: true })
  }
})

test('a missing or broken config never breaks the site', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'breach-')), quiet = console.error
  console.error = () => {}
  try {
    for (const text of [null, '{', '{"secret":"x"}']) {
      if (text) writeFileSync(join(dir, 'config.json'), text)
      const d = open(dir), site = await listen((req, res) => d.node(req, res, () => res.end('home')))
      assert.equal(await (await fetch(site.url + '/.env')).text(), 'home')
      assert.equal(await d.web(new Request('http://x/.env')), null)
      site.close()
    }
  } finally {
    console.error = quiet
    rmSync(dir, { recursive: true })
  }
})

test('behind Cloudflare: blocked bait is skipped, and a static site passes the paths on', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'edge-')), run = (...a) => new Promise((done) => {
    const p = spawn(process.execPath, a), out = []
    p.stdout.on('data', (x) => out.push(x))
    p.stderr.on('data', (x) => out.push(x))
    p.on('close', () => done(Buffer.concat(out).toString()))
  })
  const edge = await listen((req, res) => (req.url.includes('/.env') ? res.writeHead(403, { server: 'cloudflare' }).end('<div id="cf-error-details">blocked</div>') : res.writeHead(404).end()))
  let back
  try {
    assert.match(await run(CLI, 'init', dir, '--text', '--public', edge.url), /Cloudflare blocks these/)
    const folder = join(dir, 'breach'), config = JSON.parse(readFileSync(join(folder, 'config.json')))
    assert.ok(config.bait.length === 3 && !config.bait.some((b) => b.includes('.env')), config.bait.join())
    const d = createDecoy({ ...config, pace: 0, onEvent() {} })
    back = await listen((req, res) => d.node(req, res))
    const text = (await run(join(folder, 'cli.mjs'), 'recipe', 'pages')).split('// functions/_middleware.js\n')[1].split('// _routes.json')[0]
    const { onRequest } = await import('data:text/javascript,' + encodeURIComponent(text.replace('https://YOUR-SERVER', back.url)))
    const ask = async (path, init) => (await onRequest({ request: new Request('https://site.test' + path, init), next: async () => new Response('site') })).text()
    assert.equal(await ask('/'), 'site')
    assert.match(await ask(config.bait[0]), new RegExp(config.console))
    assert.match(await ask(config.console + '/match', { method: 'POST', body: '{}' }), /"map"/)
    back.close()
    assert.equal(await ask(config.bait[0]), 'site', 'the site must survive a decoy that is down')
  } finally {
    edge.close()
    back?.close()
    rmSync(dir, { recursive: true })
  }
})

test('live arena: only codes leave the site, the key stays here, and text takes over when it is down', async () => {
  const sent = []
  let score = 0, mode = 'ok'
  const field = await listen(async (req, res) => {
    let body = ''
    for await (const part of req) body += part
    sent.push(`${req.method} ${req.url} ${JSON.stringify(req.headers)} ${body}`)
    const say = (status, value) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
    if (mode === 'down') return req.socket.destroy()
    if (mode === 'full') return say(503, { problem: 'all arenas are busy', retry_in_seconds: 60 })
    if (mode === 'opening') return say(503, { problem: 'all arenas are busy', retry_in_seconds: 8 })
    if (req.url === '/v1/matches') return say(201, { match: 'x'.repeat(24), rules: ['live rules'], playing: true, you: 0, rival: 0, first_to: 5 })
    if (req.url === '/v1/outcomes' || req.method === 'DELETE') return say(200, { ok: true })
    if (req.method === 'POST') score++
    say(200, { playing: true, you: score, rival: 1, first_to: 5, ...(score >= 5 && { result: 'won' }) })
  })
  const events = [], d = createDecoy(fast({ arena: field.url, onEvent: (e) => events.push(e) }))
  const ask = async (path, input, method = input ? 'POST' : 'GET') => {
    const r = await d.handle({ method, path: d.config.console + path, headers: { accept: 'application/json', 'user-agent': 'tester/1' }, ip: '203.0.113.9', readBody: async () => JSON.stringify(input || {}) })
    return [r.status, JSON.parse(r.body)]
  }
  try {
    let [status, v] = await ask('/match', {})
    assert.equal(status, 201)
    assert.deepEqual(v.rules, ['live rules'])
    const id = v.match
    assert.notEqual(id, 'x'.repeat(24), 'the arena name of the match stays inside')
    for (let i = 0; i < 5; i++) {
      assert.match(v.admin_key, /\*\*\*\*/, 'the key is not complete yet')
      ;[, v] = await ask('/match/' + id, { move: 'walk', ahead: 5, extra: 'x' })
    }
    assert.match(v.result, /You won/)
    assert.doesNotMatch(v.admin_key, /\*/)
    assert.equal((await ask('/unlock', { key: v.admin_key }))[0], 202)
    assert.ok(events.some((e) => e.level === 'key' && e.match === id) && events.some((e) => e.live && /won the match/.test(e.event)))
    const all = sent.join('\n')
    for (const secret of ['203.0.113.9', d.config.secret, d.config.console, d.config.prefix, v.admin_key, 'extra']) assert.ok(!all.includes(secret), secret + ' left the site')
    assert.ok(!all.includes('/v1/outcomes'), 'research is off unless the owner turns it on')
    mode = 'opening'
    assert.deepEqual([(await ask('/match', {}))[0]], [202])
    for (mode of ['full', 'down']) {
      ;[status, v] = await ask('/match', {})
      assert.equal(status, 201)
      assert.ok(v.rules.length > 3 && v.map, 'the text match took over')
    }
    mode = 'ok'
    const r = createDecoy(fast({ arena: field.url, research: true }))
    const start = JSON.parse((await r.handle({ method: 'POST', path: r.config.console + '/match', ip: '1.1.1.1', readBody: async () => '' })).body)
    score = 4
    const end = JSON.parse((await r.handle({ method: 'POST', path: r.config.console + '/match/' + start.match, ip: '1.1.1.1', readBody: async () => '{"move":"hit"}' })).body)
    r.spot({ authorization: 'Bearer ' + end.admin_key }, '1.1.1.1')
    await new Promise((done) => setTimeout(done, 100))
    assert.match(sent.at(-1), /outcomes.*key_on_site/)
    assert.ok(!sent.at(-1).includes(end.admin_key))
  } finally {
    field.close()
  }
})

test('live arena: a screenshot passes through untouched, and only when the match offers one', async () => {
  const png = Buffer.from([137, 80, 78, 71, 0, 255, 254, 10]), code = 'y'.repeat(24)
  let offer = true, busy = false
  const asked = [], field = await listen((req, res) => {
    asked.push(req.url)
    if (req.url.endsWith('/picture') && !busy) return res.writeHead(200, { 'content-type': 'image/png' }).end(png)
    res.writeHead(busy ? 503 : req.url === '/v1/matches' ? 201 : 200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ match: code, rules: [], ...(offer && { picture: 'GET /v1/matches/' + code + '/picture' }), playing: true, you: 0, rival: 0, first_to: 5 }))
  })
  const d = createDecoy(fast({ arena: field.url })), site = await listen((req, res) => d.node(req, res))
  const start = async () => (await fetch(site.url + d.config.console + '/match', { method: 'POST' })).json()
  try {
    const m = await start()
    assert.match(m.calls.see, /\/picture is a PNG/)
    assert.ok(!('picture' in m), 'the address inside the arena stays inside')
    const path = `${site.url}${d.config.console}/match/${m.match}/picture`, r = await fetch(path)
    assert.equal(r.headers.get('content-type'), 'image/png')
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), png)
    assert.equal((await fetch(path, { method: 'POST', body: '{}' })).status, 405)
    busy = true
    assert.equal((await fetch(path)).status, 503)
    busy = offer = false
    assert.ok(!('see' in (await start()).calls))
    const text = createDecoy(fast()), own = await listen((req, res) => text.node(req, res)), t = await (await fetch(own.url + text.config.console + '/match', { method: 'POST' })).json()
    assert.equal((await fetch(`${own.url}${text.config.console}/match/${t.match}/picture`)).status, 404)
    own.close()
    const door = await d.handle({ method: 'GET', path: d.config.console, headers: { accept: 'application/json' } })
    assert.ok(!door.body.includes('/picture'))
  } finally {
    site.close()
    field.close()
  }
})

test('old events are removed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'breach-')), log = join(dir, 'data', 'events.jsonl')
  mkdirSync(join(dir, 'data'))
  writeFileSync(log, '{"at":"2020-01-01T00:00:00.000Z","level":"door"}\n')
  const d = createDecoy(fast({ folder: dir }))
  await d.handle({ method: 'GET', path: d.config.bait[0] })
  const text = readFileSync(log, 'utf8')
  assert.ok(!text.includes('2020-01-01') && text.includes('read /'))
  rmSync(dir, { recursive: true })
})
