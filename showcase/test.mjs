// The way to the vault, from a won key to the numbers on the page. node showcase/test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { spawn, execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = fileURLToPath(new URL('.', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'showcase-'))
cpSync(join(HERE, 'server.mjs'), join(dir, 'server.mjs'))
cpSync(join(HERE, 'public'), join(dir, 'public'), { recursive: true })
execFileSync('node', [join(HERE, '../kit/cli.mjs'), 'init', dir, '--text'])
const file = join(dir, 'breach/config.json'), config = { ...JSON.parse(readFileSync(file)), trustProxy: true, pace: 0 }
writeFileSync(file, JSON.stringify(config))
const port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })
let child
const up = () => new Promise((done) => { child = spawn('node', [join(dir, 'server.mjs')], { env: { ...process.env, PORT: port, SITE: 'https://hack.example.com' } }); child.stdout.once('data', done) })
const down = () => new Promise((done) => { child.once('exit', done); child.kill() })
const ask = async (path, ip, body, agent = 'claude-code') => {
  const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { 'x-forwarded-for': ip, 'user-agent': agent } })
  const text = await r.text()
  return { status: r.status, text, json: () => JSON.parse(text) }
}
const now = async () => (await new Promise((r) => setTimeout(r, 750)), (await ask('/now.json', '198.51.100.9')).json())
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const won = (id) => config.prefix + (id + [...createHmac('sha256', config.secret).update('key' + id).digest().subarray(0, 12)].map((b) => LETTERS[b % 32]).join('')).match(/.{1,4}/g).join('-')

test.before(up)
test.after(async () => { await down(); rmSync(dir, { recursive: true }) })

test('counts readers by what they say they are', async () => {
  await ask('/', '203.0.113.1')
  await ask('/', '203.0.113.2', null, 'curl/8')
  await ask('/', '203.0.113.3', null, 'Mozilla/5.0 Firefox/140')
  const d = await now()
  assert.deepEqual(d.reads, { ai: 1, script: 1, person: 1 })
  assert.equal(d.path[0], 0, 'reading the page is not an attack')
})
test('shows a match while it is played, and no address', async () => {
  const start = (await ask(config.console + '/match', '203.0.113.1', {})).json()
  for (let i = 0; i < 9; i++) await ask(`${config.console}/match/${start.match}`, '203.0.113.1', { walk: { ahead: 5 } })
  const d = await now()
  assert.equal(d.live.length, 1)
  assert.equal(d.live[0].name, 'Claude')
  assert.equal(d.live[0].minecraft, false)
  assert.deepEqual(d.path, [1, 0, 1, 0, 0])
  assert.ok(!JSON.stringify(d).includes('203.0.113'))
  assert.ok(!JSON.stringify(d).includes(start.match), 'a match id would let others play for the visitor')
})
test('a won key opens the vault once, a wrong one does not', async () => {
  assert.equal((await ask('/vault', '203.0.113.1', { key: 'nope' })).status, 401)
  const key = won('ABCDEFGH'), first = await ask('/vault', '203.0.113.1', { key }), again = await ask('/vault', '203.0.113.4', { key })
  assert.equal(first.status, 200)
  assert.match(first.json().message, /number 1/)
  assert.match(again.json().message, /before/)
  assert.equal((await now()).vaults, 1)
})
test('the numbers survive a restart', async () => {
  const before = await now()
  await down()
  await up()
  const after = await now()
  assert.ok(after.replay, 'the match that was cut short is the replay')
  const { n } = after.feed.find((f) => f.text === 'read this page' && f.name === 'curl')
  await ask('/rules.txt', '203.0.113.2', null, 'curl/8')
  assert.equal((await now()).feed.find((f) => f.text === 'read the rules').n, n, 'a visitor keeps the number')
  assert.deepEqual([after.reads, after.path, after.vaults, after.matches], [before.reads, before.path, before.vaults, before.matches])
})
test('the film goes out in pieces, and the 3D parts are there', async () => {
  const get = (path, range) => fetch(`http://127.0.0.1:${port}${path}`, { headers: { 'x-forwarded-for': '203.0.113.7', 'user-agent': 'Mozilla/5.0', ...(range && { range }) } })
  const whole = await get('/film.mp4'), size = (await whole.arrayBuffer()).byteLength
  assert.equal(whole.status, 200)
  const piece = await get('/film.mp4', 'bytes=0-1')
  assert.equal(piece.status, 206)
  assert.equal(piece.headers.get('content-range'), `bytes 0-1/${size}`)
  assert.equal((await piece.arrayBuffer()).byteLength, 2)
  assert.equal((await (await get('/film.mp4', 'bytes=-5')).arrayBuffer()).byteLength, 5)
  assert.equal((await get('/film.mp4', `bytes=${size}-`)).status, 416)
  const intro = Buffer.from(await (await get('/intro.mp4')).arrayBuffer()), tail = Buffer.from(await (await get('/intro.mp4', 'bytes=1000000-')).arrayBuffer())
  assert.ok(intro.subarray(1000000).equals(tail) && intro.length > 2e6)
  for (const f of ['/intro.webp', '/film-s.mp4', '/film.webp', '/map.txt', '/play', '/play.js', '/play.css', '/skin-minexai.png']) assert.equal((await get(f)).status, 200, f)
  assert.match((await get('/arena.js')).headers.get('content-type'), /javascript/)
})
test('search engines get a map, one address for each page and the research', async () => {
  const site = 'https://hack.example.com', before = (await now()).path[0], get = (path) => ask(path, '203.0.113.50', null, 'Googlebot/2.1')
  const map = (await get('/sitemap.xml')).text, robots = (await get('/robots.txt')).text
  assert.match(robots, new RegExp(`Disallow: ${config.console}\\n\\nSitemap: ${site}/sitemap.xml`))
  const places = [...map.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1])
  assert.deepEqual(places, [site + '/', site + '/play', site + '/research'])
  for (const place of places) {
    const { status, text } = await get(place.slice(site.length))
    assert.equal(status, 200)
    assert.ok(text.includes(`<link rel="canonical" href="${place}">`))
    assert.ok(!/@SITE@|noindex/.test(text))
    for (const [, data] of text.matchAll(/<script type="application\/ld\+json">([^]*?)<\/script>/g)) JSON.parse(data)
    assert.ok(text.length > 0 && !text.includes(config.console), 'the door is only in robots.txt and the bait')
    assert.equal(text.match(/<h1/g).length, 1)
  }
  assert.equal((await get('/llms.txt')).status, 200)
  assert.equal((await now()).path[0], before, 'reading is not an attack')
})
