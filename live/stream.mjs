// The live view: where everybody stands, about ten times a second. No video, so it starts at once and one viewer costs 2 kB a second.
// The page already has the blocks. Same idea as MCCTV by MarcelMediaDev (MIT), written new for this arena.
const viewers = new Set(), MOST = 300, PER_IP = 6

export function watch(req, res, ip, code) {
  const head = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' }
  if (viewers.size >= MOST || [...viewers].filter((v) => v.ip === ip).length >= PER_IP) return res.writeHead(429, head).end()
  res.writeHead(200, { ...head, 'content-type': 'text/event-stream', 'x-accel-buffering': 'no' })
  res.write('retry: 3000\n\n')
  req.socket.setNoDelay(true)
  const v = { res, ip, code, arena: null, sent: '', at: 0 }
  viewers.add(v)
  res.on('close', () => viewers.delete(v))
}
export const watched = (arena) => [...viewers].some((v) => v.arena === arena)
export const count = () => viewers.size

/** The arena that is worth watching: the one with your own guard, else a fight, else where guards wait. */
function choose(v, arenas, guardOf) {
  const up = arenas.filter((a) => a.state === 'ready'), mine = v.code && guardOf(v.code)
  if (mine) return mine.arena
  if (v.arena?.state === 'ready' && v.arena.session) return v.arena
  return up.find((a) => a.session && a.guards.size) || up.find((a) => a.session) || [...up].sort((a, b) => b.guards.size - a.guards.size)[0] || null
}
async function frame(a) {
  const bodies = [a.session?.bot, a.blue, a.red, ...[...a.guards.values()].map((g) => g.bot)].filter((b) => b && !b.gone)
  const poses = await Promise.all(bodies.map(async (b) => [b, await b.ask({ t: 'pose' }).catch(() => null)])), who = [], seen = new Set()
  const label = (n) => (n === 'MxBlue1' ? ['attacker', a.session?.family || 'AI'] : n === 'MxRed2' || n === 'MxBlue2' ? ['house', 'MineXAI'] : ['guard', a.guards.get(n)?.family || 'AI'])
  for (const [b, p] of poses) if (p?.ready && p.at[1] < 96) seen.add(b.name), who.push([b.name, ...label(b.name), ...p.at, p.yaw, p.pitch, p.hp, p.hits])
  // People are only seen through the eyes of our players, and never by name.
  let i = 0
  for (const [, p] of poses) for (const [n, x, y, z, hp] of p?.others || []) if (!/^Mx/.test(n) && !seen.has(n)) seen.add(n), who.push(['P' + ++i, 'person', 'A player', x, y, z, null, 0, hp, 0])
  return { a: a.n, calm: !a.session, score: a.session ? a.score : null, who }
}
let running = false
export async function beat(arenas, guardOf) {
  if (running || !viewers.size) return
  running = true
  try {
    const wanted = new Map()
    for (const v of viewers) {
      v.arena = choose(v, arenas, guardOf)
      wanted.set(v.arena, null)
    }
    await Promise.all([...wanted.keys()].map(async (a) => wanted.set(a, JSON.stringify(a ? await frame(a) : { a: 0, calm: true, who: [] }))))
    for (const v of viewers) {
      const you = v.code && guardOf(v.code)?.name, text = you ? wanted.get(v.arena).replace('{', `{"you":"${you}",`) : wanted.get(v.arena)
      // A still picture is sent once a second. A slow viewer skips pictures instead of falling behind.
      if ((text === v.sent && Date.now() - v.at < 1000) || v.res.writableLength > 20000) continue
      v.sent = text
      v.at = Date.now()
      v.res.write(`data: ${text}\n\n`)
    }
  } finally {
    running = false
  }
}
export function closeAll() {
  for (const v of viewers) v.res.end()
}
