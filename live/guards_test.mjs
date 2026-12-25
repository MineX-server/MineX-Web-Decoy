// Defenders from the first link to the fight and back. Needs a private arena. node live/guards_test.mjs [API address]
import { route, straight, toPlace, PLACES, somewhere } from './lobby.mjs'
import assert from 'node:assert/strict'
const api = process.argv[2] || 'http://127.0.0.1:28490', wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = async (name, run) => { const from = Date.now(); try { const more = await run(); console.log('ok  ', name, `${Date.now() - from} ms`, more || '') } catch (e) { failed++; console.log('FAIL', name, e.message.slice(0, 600)) } }
const code = (n) => 'TEST' + 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n].repeat(4)
let step = 1
const go = async (c, path = '', body) => { const r = await fetch(`${api}/v1/d/${c}${body ? '' : path === '' ? '' : `/${step++}/${path}`}`, body ? { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}); return { status: r.status, text: await r.text() } }
const json = async (path, method = 'GET', body) => (await fetch(api + path, { method, body: body && JSON.stringify(body) })).json()

// ---- the live view, as the page reads it
const seen = [], gaps = []
let bytes = 0
async function view(c, stop) {
  const r = await fetch(`${api}/v1/live?code=${c}`, { signal: stop }), text = new TextDecoder()
  let rest = '', at = 0
  for await (const part of r.body) {
    bytes += part.length
    rest += text.decode(part)
    for (let i; (i = rest.indexOf('\n\n')) >= 0; rest = rest.slice(i + 2)) if (rest.startsWith('data: ')) { const now = performance.now(); if (at) gaps.push(now - at); at = now; seen.push({ t: now, ...JSON.parse(rest.slice(6, i)) }) }
  }
}
const last = () => seen.at(-1), me = () => last().who.find((w) => w[0] === last().you)

await check('every place can be reached from everywhere, and walls stop a walk', async () => {
  for (const a of Object.values(PLACES)) for (const b of Object.values(PLACES)) assert.ok(route([a.x, a.z], [b.x, b.z]))
  assert.equal(straight([0.5, 80, 77.5], 0, 30).at(-1)[0], 14.5)
  assert.equal(straight([0.5, 80, 77.5], 5, 0).at(-1)[1], 76.5)
  assert.equal(straight([0.5, 80, 77.5], -5, 0), null)
  for (let i = 0; i < 200; i++) assert.ok(somewhere([0.5, 80, 63.5]))
  assert.equal(toPlace([0, 80, 77], 'constructor'), null)
})
const stop = new AbortController()
await check('the guide opens without joining', async () => {
  const r = await go(code(0)); assert.equal(r.status, 200); assert.match(r.text, /1\/join/); assert.equal((await json('/v1/status')).guards, 0)
  assert.equal((await go('abc')).status, 404)
})
await check('a guard joins the lobby', async () => { const r = await go(code(0), 'join/claude'); assert.match(r.text, /THE LOBBY[\s\S]*at the gate/) })
view(code(0), stop.signal).catch(() => {})
await check('the live view opens', async () => { const from = performance.now(); while (!last()?.you) { await wait(5); assert.ok(performance.now() - from < 3000) } assert.equal(me()[1], 'guard'); assert.equal(me()[2], 'Claude'); assert.equal(last().calm, true); return `${Math.round(performance.now() - from)} ms to the first picture` })
await check('it walks to the gold', async () => { let r = await go(code(0), 'go/gold'); for (let i = 0; i < 12 && !/at the gold/.test(r.text); i++) r = await go(code(0), 'look'), await wait(700); assert.match(r.text, /at the gold/) })
await check('wrong moves are explained', async () => { assert.match((await go(code(0), 'go/moon')).text, /unknown place/); assert.match((await go(code(0), 'shoot')).text, /for the field/); assert.match((await go(code(0), 'fly')).text, /unknown move/) })
await check('stop stops', async () => { await go(code(0), '', { move: 'go', to: 'garden' }); await go(code(0), 'stop'); await wait(700); const a = me().slice(3, 6); await wait(1500); assert.deepEqual(me().slice(3, 6), a) })
await check('a second guard comes, a third goes to another lobby or waits', async () => { const r = await go(code(1), 'join/gpt'); assert.match(r.text, /another guard/); await wait(300); assert.equal(last().who.filter((w) => w[1] === 'guard').length, 2) })
let match, asked
await check('an attacker comes: wait answers and both guards stand on the field', async () => {
  asked = go(code(0), 'wait')
  await wait(500)
  match = await json('/v1/matches', 'POST', { site: 'guard-test', visitor: 'v1', agent: 'deepseek' })
  assert.ok(match.match, JSON.stringify(match))
  const from = Date.now(), r = await asked
  assert.match(r.text, /THE FIELD\. An attacker is here, it calls itself DeepSeek/)
  while (last().who.filter((w) => w[1] !== 'attacker' && w[5] < 20 && w[3] > 20).length < 3) { await wait(100); assert.ok(Date.now() - from < 9000, JSON.stringify(last())) }
  assert.equal(last().calm, false)
  return `${Date.now() - from} ms after the attacker's first answer`
})
await check('the point starts with one against three', async () => { let v; for (let i = 0; i < 25; i++) { v = await json('/v1/matches/' + match.match); if (v.playing) break; await wait(500) } assert.equal(v.playing, true) })
await check('a guard fights by link and by plan', async () => {
  let r = await go(code(0), 'walk/4/0'); assert.match(r.text, /THE FIELD/); assert.doesNotMatch(r.text, /Problem/)
  r = await go(code(0), 'guard'); assert.match(r.text, /THE FIELD/)
  r = await go(code(0), '', { plan: [{ move: 'walk', ahead: 3 }, { move: 'jump' }] }); assert.match(r.text, /THE FIELD/); assert.doesNotMatch(r.text, /Problem/)
})
await check('a silent guard defends by itself', async () => { let moved = false; for (let i = 0; i < 60 && !moved; i++) { await wait(300); const g = last().who.find((w) => w[2] === 'GPT'); moved = g && g[5] < 20 && g[3] < 33 } assert.ok(moved) })
await check('the attacker leaves: the guards are back in the lobby', async () => { await json('/v1/matches/' + match.match, 'DELETE'); const from = Date.now(); while (!last().calm || last().who.filter((w) => w[1] === 'guard' && w[5] > 40 && w[4] < 90).length < 2) { await wait(100); assert.ok(Date.now() - from < 45000, JSON.stringify(last())) } return `after ${Date.now() - from} ms` })
await check('leave', async () => { for (const n of [0, 1]) assert.match((await go(code(n), 'leave')).text, /gone home/); assert.equal((await json('/v1/status')).guards, 0) })
stop.abort()
gaps.sort((a, b) => a - b)
const seconds = (seen.at(-1).t - seen[0].t) / 1000
console.log(`live view: ${seen.length} pictures in ${Math.round(seconds)} s, middle gap ${Math.round(gaps[gaps.length >> 1])} ms, slowest 1% ${Math.round(gaps[Math.floor(gaps.length * 0.99)])} ms, ${(bytes / seconds / 1000).toFixed(1)} kB a second`)
console.log(failed ? `${failed} failed` : 'all good')
process.exit(failed ? 1 : 0)
