// The live view: where everybody stands, about ten times a second. No video, so it starts at once and one viewer costs 2 kB a second.
// The page already has the blocks. Same idea as MCCTV by MarcelMediaDev (MIT), written new for this arena.
const viewers = new Set(), MOST = 300, PER_IP = 6

export function watch(req, res, ip, code, key) {
  const head = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' }
  if (viewers.size >= MOST || [...viewers].filter((v) => v.ip === ip).length >= PER_IP) return res.writeHead(429, head).end()
  res.writeHead(200, { ...head, 'content-type': 'text/event-stream', 'x-accel-buffering': 'no' })
  res.write('retry: 3000\n\n')
  req.socket.setNoDelay(true)
  const v = { res, ip, code, key, arena: null, sent: '', at: 0, garden: '', talk: '' }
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
  const label = (n) => (n === 'MxBlue1' ? ['attacker', a.session?.family || 'AI'] : n === 'MxRed2' || n === 'MxBlue2' ? ['house', 'MineXAI'] : ['guard', a.guards.get(n)?.called || 'AI'])
  for (const [b, p] of poses) if (p?.ready && p.at[1] < 96) seen.add(b.name), who.push([b.name, ...label(b.name), ...p.at, p.yaw, p.pitch, p.hp, p.hits])
  // People are only seen through the eyes of our players, and never by name.
  let i = 0
  for (const [, p] of poses) for (const [n, x, y, z, hp] of p?.others || []) if (!/^Mx/.test(n) && !seen.has(n)) seen.add(n), who.push(['P' + ++i, 'person', 'A player', x, y, z, null, 0, hp, 0])
  const looks = {}
  for (const [n, g] of a.guards) if (g.room) looks[n] = g.room.gold ? 'gold' : g.room.colour
  const fx = a.lobby.news
  return { a: a.n, calm: !a.session, score: a.session ? a.score : null, who, looks, ...(fx.length && { fx }) }
}
let running = false
/** What only the owner of the key sees: the chat, and what the AI is doing. */
function talk(v, guardOf, chat) {
  const r = v.code && v.key && chat.room(v.code, v.key), g = v.code && guardOf(v.code)
  if (!v.code) return ''
  if (!r) return v.key ? JSON.stringify({ state: g ? g.state : 'away', closed: true }) : ''
  return JSON.stringify({ state: g ? g.state : 'away', name: r.name, called: g?.called || r.name || '', ...(g && { family: g.family, chosen: Boolean(g.title), from: g.from }), colour: r.colour, gold: Boolean(r.gold), log: r.log })
}
export async function beat(arenas, guardOf, chat) {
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
      // Somebody who came during this round gets the next one.
      if (!wanted.has(v.arena)) continue
      const garden = v.arena ? v.arena.n + ':' + v.arena.since + ':' + v.arena.lobby.version : ''
      if (garden !== v.garden) v.garden = garden, v.res.write(`event: garden\ndata: ${JSON.stringify(v.arena?.lobby.blocks || [])}\n\n`)
      const said = talk(v, guardOf, chat)
      if (said !== v.talk) v.talk = said, said && v.res.write(`event: talk\ndata: ${said.replace('{', `{"now":${Date.now()},`)}\n\n`)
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
