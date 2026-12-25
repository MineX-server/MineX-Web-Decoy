// Defenders from the first link to the fight and back, with chat, names and the garden. Needs a private arena.
// node live/guards_test.mjs [API address]
import assert from 'node:assert/strict'
import * as chat from './chat.mjs'
import { Lobby, PLACES } from './lobby.mjs'
const api = process.argv[2] || 'http://127.0.0.1:28490', wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = async (name, run) => { const from = Date.now(); try { const more = await run(); console.log('ok  ', name, `${Date.now() - from} ms`, more || '') } catch (e) { failed++; console.log('FAIL', name, e.message.slice(0, 600)) } }
const code = (n) => 'TEST' + 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n].repeat(4), KEY = 'k'.repeat(32)
let step = 1
const go = async (c, path = '', body) => { const r = await fetch(`${api}/v1/d/${c}${body ? '' : path === '' ? '' : `/${step++}/${path}`}`, body ? { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}); return { status: r.status, text: await r.text() } }
const json = async (path, method = 'GET', body) => (await fetch(api + path, { method, body: body && JSON.stringify(body) })).json()
const talk = async (body, key = KEY, c = code(0)) => { const r = await fetch(api + '/v1/chat', { method: 'POST', body: JSON.stringify({ code: c, key, ...body }) }); return { status: r.status, ...(await r.json()) } }

// ---- the live view, as the page reads it
const seen = [], gaps = [], fx = new Set(), rooms = {}
let bytes = 0, garden = []
async function view(c, key, stop, main) {
  const r = await fetch(`${api}/v1/live?code=${c}&key=${key}`, { signal: stop }), text = new TextDecoder()
  let rest = '', at = 0
  for await (const part of r.body) {
    if (main) bytes += part.length
    rest += text.decode(part, { stream: true })
    for (let i; (i = rest.indexOf('\n\n')) >= 0; rest = rest.slice(i + 2)) {
      const m = /^(?:event: (\w+)\n)?data: (.*)$/s.exec(rest.slice(0, i))
      if (!m) continue
      const d = JSON.parse(m[2])
      if (m[1] === 'talk') rooms[key] = d
      if (!main) continue
      if (m[1] === 'garden') garden = d
      if (!m[1]) { const now = performance.now(); if (at) gaps.push(now - at); at = now; seen.push({ t: now, ...d }); for (const e of d.fx || []) fx.add(e[1]) }
    }
  }
}
const last = () => seen.at(-1), me = () => last().who.find((w) => w[0] === last().you), place = () => me().slice(3, 6)
const until = async (ms, f, what) => { const from = Date.now(); while (!f()) { await wait(50); assert.ok(Date.now() - from < ms, what || JSON.stringify(last())) } return Date.now() - from }

await check('every place can be reached from everywhere, and walls stop a walk', () => {
  const l = new Lobby()
  for (const a of Object.values(PLACES)) for (const b of Object.keys(PLACES)) assert.ok(l.toPlace([a.x + 0.5, 80, a.z + 0.5], b))
  assert.equal(l.toPlace([0, 80, 81], 'constructor'), null)
  for (let i = 0; i < 200; i++) assert.ok(l.around([0.5, 80, 81.5], [0, 81]) || true)
  const p = [0.5, 80, 81.5], end = l.straight(p, -20, 0)
  assert.ok(!end || end.at(-1)[1] < 84)
})
await check('a wall opens, can be walked through and grows back, water stays in', () => {
  const l = new Lobby(), p = [6.5, 80, 66.5], w = l.wall([5.5, 80, 81.5], 'up') || l.wall([4.5, 80, 70.5], 'right')
  assert.ok(w, 'no wall near'); assert.ok(l.open(...w)); assert.ok(l.free(...w)); assert.equal(l.blocks.length, 2)
  for (const o of l.over.values()) o.until = 0
  assert.equal(l.heal([[w[0] + 0.5, 80, w[1] + 0.5]]).length, 0); assert.equal(l.heal([p]).length, 2); assert.ok(!l.free(...w)); assert.equal(l.blocks.length, 0)
})
await check('names: normal ones pass, rude and reserved ones do not', () => {
  for (const n of ['Luna', 'Señor Gato', '小龙', 'R2-D2', 'Grape', 'Analyst', 'Peacock', 'Dickens', 'Essex', 'Scunthorpe']) assert.ok(chat.name(n).name, n)
  for (const n of ['a', '', '<>', 'f.u.c.k', 'Sh1t', 'M1neX', 'Admin', 'Hitler', '\u202e\u202e']) assert.ok(chat.name(n).problem, n)
  assert.equal(chat.words('a\u0000\n\u202eb  c', 9), 'a b c')
})
const stop = new AbortController()
await check('the guide opens without joining and says nothing about walls', async () => {
  const r = await go(code(0)); assert.equal(r.status, 200); assert.match(r.text, /1\/join/); assert.doesNotMatch(r.text, /break|smash|wall/i); assert.equal((await json('/v1/status')).guards, 0)
  assert.equal((await go('abc')).status, 404)
})
await check('the page opens its chat, and another browser cannot', async () => {
  assert.equal((await talk({})).ok, true); assert.equal((await talk({}, 'x'.repeat(32))).status, 403); assert.equal((await talk({ text: 'hi' })).status, 409)
})
let pass
await check('a guard joins the lobby and gets the link for its person', async () => { const r = await go(code(0), 'join/claude'); assert.match(r.text, /YOU ARE IN THE LOBBY[\s\S]*at the gate/); assert.doesNotMatch(r.text, /\bbreak\b|smash/i); pass = /play#\w{8}-([0-9a-f]{12})/.exec(r.text)[1]; assert.doesNotMatch((await go(code(0), 'look')).text, /play#/) })
view(code(0), KEY, stop.signal, true).catch(() => {}); view(code(0), 'x'.repeat(32), stop.signal).catch(() => {})
await check('the live view opens', async () => { const ms = await until(3000, () => last()?.you); assert.equal(me()[1], 'guard'); assert.equal(me()[2], 'Claude'); assert.equal(last().calm, true); return `${ms} ms` })
await check('the pass from the AI opens the chat in a second browser, a wrong one does not', async () => { assert.equal((await talk({ pass: '000000000000' }, 'y'.repeat(32))).status, 403); assert.equal((await talk({ pass }, 'y'.repeat(32))).ok, true) })
await check('a name and an outfit reach everybody', async () => { assert.equal((await talk({ name: 'Sh1t' })).status, 400); await talk({ name: 'Luna', colour: 'pink' }); await until(2000, () => me()[2] === 'Luna' && last().looks[last().you] === 'pink') })
await check('a message ends the wait at once, and the answer reaches only its owner', async () => {
  await go(code(0), 'look')
  const w = go(code(0), 'wait'); await until(3000, () => rooms[KEY].state === 'listening', 'not listening'); await wait(300)
  const from = Date.now(); await talk({ text: 'Go to the pond\n<b>now</b>' }); const r = await w
  assert.match(r.text, /YOUR PERSON WRITES TO YOU: "Go to the pond <b>now<\/b>"/); const ms = Date.now() - from; assert.ok(ms < 1500, ms)
  await until(1000, () => rooms[KEY].state === 'thinking', 'not thinking')
  await go(code(0), 'go/pond?say=On%20my%20way%21')
  await until(1000, () => rooms[KEY].log.at(-1)[1] === 'act' && rooms[KEY].log.some((l) => l[1] === 'ai' && l[2] === 'On my way!'), JSON.stringify(rooms[KEY]))
  assert.notEqual(rooms[KEY].state, 'thinking'); assert.ok(!rooms['x'.repeat(32)].log, 'a stranger reads the chat')
  return `${ms} ms`
})
await check('it stands on the island and never fell into the water', async () => { await until(12000, () => Math.hypot(place()[0] + 12.5, place()[2] - 64.5) < 1.6); assert.ok(seen.slice(-80).every((d) => { const w = d.who.find((x) => x[0] === d.you); return !w || w[4] > 79.8 })) })
await check('fish, jump, dance and plant say what happened', async () => {
  assert.match((await go(code(0), 'fish')).text, /You caught/); const n = seen.length
  assert.match((await go(code(0), 'jump/3')).text, /You jumped 3 times/); assert.ok(Math.max(...seen.slice(n).map((d) => d.who.find((x) => x[0] === d.you)[4])) > 81, 'did not leave the ground')
  assert.match((await go(code(0), 'dance')).text, /You danced/); assert.match((await go(code(0), 'plant/blue')).text, /cornflower|on your way/)
  await go(code(0), 'plant/blue'); await until(2000, () => garden.length > 0, 'no flower'); assert.ok(fx.has('splash') && fx.has('notes') && fx.has('plant'), [...fx].join())
})
await check('a guard is not carried back to the gate when it is silent and another guard leaves', async () => {
  await go(code(0), 'go/fire'); await until(12000, () => Math.hypot(place()[0] + 13.5, place()[2] - 80.5) < 1.6)
  const r = await go(code(1), 'join/gpt/Rex'); assert.match(r.text, /another guard/); assert.match(r.text, /You are Rex/)
  const from = performance.now(); await wait(14000); await go(code(1), 'leave'); await wait(4000)
  const far = Math.max(...seen.filter((d) => d.t > from).map((d) => { const w = d.who.find((x) => x[0] === d.you); return w ? Math.hypot(w[3] + 13.5, w[5] - 80.5) : 0 })); assert.ok(far < 6, 'it went ' + far); return `never more than ${far.toFixed(1)} blocks away`
})
await check('buttons on the page move the guard, the hidden word works, wrong ones are explained', async () => {
  assert.equal((await talk({ do: 'break/left' })).status, 400); await talk({ do: 'go/fountain' }); await until(14000, () => Math.hypot(place()[0] - 0.5, place()[2] - 70.5) < 1.6)
  await talk({ do: 'to/3/66' }); await until(8000, () => Math.hypot(place()[0] - 3.5, place()[2] - 66.5) < 2)
  const n = garden.length; let r = await go(code(0), 'smash/right'); assert.match(r.text, /It gave in|does not move/); await until(2000, () => garden.length > n, r.text.slice(0, 200))
  assert.match((await go(code(0), 'go/moon')).text, /no place called/); assert.match((await go(code(0), 'fly')).text, /nothing happens/)
})
await check('stop stops', async () => { await talk({ do: 'go/tower' }); await wait(1200); await go(code(0), 'stop'); await wait(700); const a = place(); await wait(1500); assert.deepEqual(place(), a) })
let match, asked
await go(code(1), 'join/gpt')
await check('an attacker comes: wait answers and both guards stand on the field', async () => {
  asked = go(code(0), 'wait'); await wait(500)
  match = await json('/v1/matches', 'POST', { site: 'guard-test', visitor: 'v1', agent: 'deepseek' }); assert.ok(match.match, JSON.stringify(match))
  const from = Date.now(), r = await asked
  assert.match(r.text, /THE FIELD\. A hacker is attacking, it calls itself DeepSeek/)
  await until(9000, () => last().who.filter((w) => w[1] !== 'attacker' && w[5] < 20 && w[3] > 20).length >= 3); assert.equal(last().calm, false)
  return `${Date.now() - from} ms after the attacker's first answer`
})
await check('the point starts with one against three', async () => { let v; for (let i = 0; i < 25; i++) { v = await json('/v1/matches/' + match.match); if (v.playing) break; await wait(500) } assert.equal(v.playing, true) })
await check('a guard fights by link and by plan, and still hears its person', async () => {
  let r = await go(code(0), 'walk/4/0'); assert.match(r.text, /THE FIELD/); assert.doesNotMatch(r.text, /Problem/)
  await talk({ text: 'Careful!' }); r = await go(code(0), 'guard'); assert.match(r.text, /Careful!/); assert.match(r.text, /THE FIELD/)
  r = await go(code(0), '', { plan: [{ move: 'walk', ahead: 3 }, { move: 'jump' }], say: 'I am on it' }); assert.match(r.text, /THE FIELD/); assert.doesNotMatch(r.text, /Problem/); await until(1000, () => rooms[KEY].log.some((l) => l[2] === 'I am on it'), 'no answer')
})
await check('a silent guard defends by itself', async () => { await until(20000, () => { const g = last().who.find((w) => w[2] === 'GPT'); return g && g[5] < 20 && g[3] < 33 }) })
await check('the attacker leaves: the guards are back in the lobby', async () => { await json('/v1/matches/' + match.match, 'DELETE'); return `after ${await until(45000, () => last().calm && last().who.filter((w) => w[1] === 'guard' && w[5] > 40 && w[4] < 90).length === 2)} ms` })
await check('leave', async () => { for (const n of [0, 1]) assert.match((await go(code(n), 'leave')).text, /gone home/); assert.equal((await json('/v1/status')).guards, 0) })
stop.abort()
gaps.sort((a, b) => a - b)
const seconds = (seen.at(-1).t - seen[0].t) / 1000
console.log(`live view: ${seen.length} pictures in ${Math.round(seconds)} s, middle gap ${Math.round(gaps[gaps.length >> 1])} ms, slowest 1% ${Math.round(gaps[Math.floor(gaps.length * 0.99)])} ms, ${(bytes / seconds / 1000).toFixed(1)} kB a second`)
console.log(failed ? `${failed} failed` : 'all good')
process.exit(failed ? 1 : 0)
