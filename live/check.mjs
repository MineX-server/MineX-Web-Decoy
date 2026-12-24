// Plays matches over the public API with a plain player that uses only what the view says.
// node live/check.mjs [PLAYERS] [SECONDS] [URL]
const [players = 1, seconds = 45, base = 'http://127.0.0.1:26090'] = process.argv.slice(2)
const wait = (ms) => new Promise((done) => setTimeout(done, ms)), end = Date.now() + seconds * 1000
const call = async (path, method = 'GET', body) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(40000) })
  return [r.status, await r.json()]
}
export function choose(v) {
  const g = v.goal, near = Math.min(99, ...v.rivals.map((r) => r.distance))
  if (near < 2.8) return { move: 'hit' }
  if (near < 22 && v.arrow) return { move: 'shoot' }
  if (g.ahead > 11.5) return { move: 'walk', ahead: Math.min(12, g.ahead - 11), right: Math.abs(g.right) > 0.3 ? g.right : 0 }
  if (g.ahead > 0.8 && Math.abs(g.right) < 4.5) return { plan: [{ move: 'walk', ahead: 0, right: 5 + g.right }, { move: 'walk', ahead: g.ahead, right: 0 }, { move: 'walk', ahead: 0, right: -5 }] }
  if (g.ahead > 0.8) return { move: 'walk', ahead: g.ahead, right: 0 }
  return { move: 'walk', ahead: 0, right: g.right }
}
async function one(n) {
  let status, v
  for (;;) {
    ;[status, v] = await call('/v1/matches', 'POST', { site: 'check', visitor: 'v' + n, agent: 'check/1.0' })
    if (status === 201 || Date.now() > end) break
    await wait(1500)
  }
  if (status !== 201) return { n, status, v }
  const id = v.match, from = Date.now(), wrong = {}
  let moves = 0, far = 99, worst = 0
  while (!v.result && Date.now() < end) {
    const t = Date.now()
    ;[status, v] = v.playing && v.goal ? (moves++, await call('/v1/matches/' + id, 'POST', choose(v))) : (await wait(400), await call('/v1/matches/' + id))
    worst = Math.max(worst, Date.now() - t)
    if (v.problem) wrong[v.problem] = (wrong[v.problem] || 0) + 1
    if (v.goal) far = Math.min(far, v.goal.ahead)
    if (status >= 500 || status === 404) break
  }
  if (!v.result) await call('/v1/matches/' + id, 'DELETE')
  return { n, status, seconds: Math.round((Date.now() - from) / 1000), moves, score: [v.you, v.rival], result: v.result || null, nearest_to_goal: far, slowest_answer_ms: worst, wrong }
}
console.log((await Promise.all(Array.from({ length: Number(players) }, (_, i) => one(i + 1)))).map((r) => JSON.stringify(r)).join('\n'))
