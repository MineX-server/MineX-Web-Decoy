// Visitors who come and go quickly must never leave a field shut. node live/seat.mjs [API address]
const api = process.argv[2] || 'http://127.0.0.1:26090'
const ask = async (path, method = 'GET', body) => { const r = await fetch(api + path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return [r.status, await r.json()] }
let bad = 0
for (let i = 1; i <= 8; i++) {
  const from = Date.now(), [status, m] = await ask('/v1/matches', 'POST', { site: 'seat-test', visitor: 'v' + i, agent: 'seat-test' })
  const [, view] = m.match ? await ask('/v1/matches/' + m.match) : [0, {}], ok = status === 201 && !m.result && !view.result && !view.problem
  console.log(ok ? 'ok  ' : 'FAIL', i, status, m.result || m.problem || 'playing', `${Date.now() - from} ms`)
  bad += !ok
  if (m.match) await ask('/v1/matches/' + m.match, 'DELETE')
  await new Promise((r) => setTimeout(r, i % 2 ? 0 : 600))
}
process.exit(bad ? 1 : 0)
