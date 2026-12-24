// The same visitor who starts again must get live Minecraft every time, also when the old match was never closed.
const api = process.argv[2] || 'http://127.0.0.1:26090'
let bad = 0
const ids = []
for (let i = 1; i <= 4; i++) {
  const r = await fetch(api + '/v1/matches', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ site: 'again-test', visitor: 'same', agent: 'seat-test' }) }), m = await r.json()
  const ok = r.status === 201 && !m.result
  console.log(ok ? 'ok  ' : 'FAIL', i, r.status, m.problem || m.result || 'playing')
  bad += !ok
  ids.push(m.match)
}
for (const id of ids) if (id) await fetch(`${api}/v1/matches/${id}`, { method: 'DELETE' })
process.exit(bad ? 1 : 0)
