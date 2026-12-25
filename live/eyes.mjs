// What an AI player sees and how one of its moves is played out. The same rules as client/eyes.py, for the live service.
import { readFileSync } from 'node:fs'

export const RULES = JSON.parse(readFileSync(new URL('./rules.json', import.meta.url), 'utf8'))
export const MOVES = ['walk', 'jump', 'place', 'break', 'hit', 'shoot', 'wait', 'stop', 'look']
const WHY = {
  waiting: 'the point has not started yet', busy: 'you are still shooting or breaking', cooldown: 'too soon after the last one',
  no_target: 'no rival in range and in sight', no_arrow: 'your arrow is not back yet', bounds: 'too far, or outside the area where blocks can go',
  blocked: 'no clear reach to that spot, or nothing to attach to', occupied: 'you are standing there', empty: 'nothing to break there',
  protected: 'that is part of the field', height: 'too high', rate_limited: 'more than one move per second', outside_arena: 'you are off the field'
}
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const news = (v) => v.view?.news || []
const near = (v) => Math.min(99, ...(v.view?.rivals || []).map((r) => r.distance))
const clock = (v) => v.hud.match(/\b(\d{1,2}:\d\d|FINAL)\b/)?.[0] || null
/** A point is running. Before the first one and after a goal there is a short countdown. */
export const running = (v) => v.active && v.activity !== 'waiting' && clock(v) !== null
let serial = 0

/** Check one move from outside. Returns a clean copy, or a string that says what is wrong. */
export function read(move) {
  if (!move || typeof move !== 'object' || Array.isArray(move)) return 'a move is JSON such as {"move":"walk","ahead":12,"right":0}'
  if (!MOVES.includes(move.move)) return `unknown move, use one of ${MOVES.join(', ')}`
  const out = { move: move.move }
  for (const k of ['ahead', 'right'])
    if (move[k] !== undefined && move[k] !== null) {
      if (typeof move[k] !== 'number' || !(Math.abs(move[k]) <= 100)) return `${k} must be a number of blocks`
      out[k] = move[k]
    }
  // One walk covers 20 blocks. A longer one goes as far as it can in that direction.
  const far = move.move === 'walk' ? Math.hypot(out.ahead || 0, out.right || 0) : 0
  if (far > 20) for (const k of ['ahead', 'right']) if (out[k]) out[k] = Math.trunc((out[k] * 200) / far) / 10
  return out
}

/** Send one move, wait until it has played out and return { wrong, view, cut }. cut means something happened that needs a new decision. */
export async function act(body, m, patience = 3000) {
  let view = await body.ask({ t: 'perceive' })
  if (m.move === 'look') return { view }
  // A move sent during the countdown is played when the point starts.
  for (const until = Date.now() + 12000; !running(view) && clock(view) !== 'FINAL' && Date.now() < until; ) {
    await wait(250)
    view = await body.ask({ t: 'perceive' })
  }
  const life = (v) => String([v.blue, v.red, v.deaths, v.voids, v.warps]), start = life(view), begun = view.tick, health = view.health, told = news(view).length, from = Date.now()
  // Something new: a goal, a new life, a hit or other news. Old news drops off the list, so its age counts as well as its length.
  const changed = () => life(view) !== start || view.health < health - 0.1 || news(view).length > told || (parseInt(news(view).at(-1)) + 1) * 20 <= view.tick - begun
  if (m.move === 'wait') {
    // Until something happens or the arrow is back, so a player does not have to ask again and again.
    const armed = view.arrow
    while (Date.now() - from < 3000 && !changed() && (armed || !view.arrow)) {
      await wait(200)
      view = await body.ask({ t: 'perceive' })
    }
    return { view, cut: changed() }
  }
  const send = (move) => {
    const input = { t: 'intent', id: 'm' + ++serial, kind: move.move }
    if (['walk', 'place', 'break'].includes(move.move) && (move.ahead !== undefined || move.right !== undefined)) Object.assign(input, { x: move.ahead || 0, z: move.right || 0 })
    return body.ask(input)
  }
  let answer = await send(m)
  // The player is still finishing its last move. That is our timing, not a mistake, so try again for a moment.
  while (!answer.ok && Date.now() - from < ({ cooldown: 1500, busy: 1500, rate_limited: 1500, outside_arena: 4000, waiting: 4000 }[answer.code] || 0)) {
    await wait(120)
    answer = await send(m)
  }
  if (!answer.ok) return { wrong: WHY[answer.code] || answer.code || 'unavailable', view: await body.ask({ t: 'perceive' }) }
  await wait(300)
  view = await body.ask({ t: 'perceive' })
  if (m.move === 'hit') {
    // Like holding the button down: swing again while the rival is still in reach.
    while (Date.now() - from < 1700 && view.health >= health - 0.1 && near(view) < 2.85) {
      await wait(330)
      await send(m)
      view = await body.ask({ t: 'perceive' })
    }
  } else
    while (['moving', 'clearing', 'aiming'].includes(view.activity) && !changed() && Date.now() - from < patience) {
      await wait(180)
      view = await body.ask({ t: 'perceive' })
    }
  return { view, cut: changed() }
}

/** One open path to the goal from here, as a plan the player can send, change or ignore. It knows nothing about fights. */
export function way(goal, rivals = []) {
  if (!goal) return null
  const tidy = (n) => Math.round(n * 10) / 10, { ahead, right } = goal, plan = []
  const go = (a, r) => (Math.abs(a) > 0.3 || Math.abs(r) > 0.3) && plan.push({ move: 'walk', ahead: tidy(a), right: tidy(r) })
  // Around the end of the wall that is farther from the rival, then into the hole.
  const near = [...rivals].sort((a, b) => a.distance - b.distance)[0]
  const side = Math.abs(right) >= 4.5 ? -Math.sign(right) : near && near.right > right ? -1 : 1
  const around = (from) => {
    if (Math.abs(right) < 4.5) go(0, right + 5 * side)
    go(from, 0)
    go(0, Math.abs(right) < 4.5 ? -5 * side : right)
  }
  if (ahead > 11.5) {
    // Straight over the bridge and onto the rival's island, up to the wall. The whole way when it fits in one plan.
    if (Math.abs(right) > 0.3) go(0, right)
    for (let left = ahead - 11; left > 0.3 && plan.length < 5; left -= 20) go(Math.min(20, left), 0)
    if (plan.length <= 2 && Math.abs(right) <= 0.3) around(11)
  } else if (ahead > 0.8) around(ahead)
  else go(ahead, right)
  return plan.length ? plan : null
}

/** The view for a player that speaks HTTP. */
export function show(view, wrong) {
  const v = view.view || {}, blue = view.agent.startsWith('MxBlue')
  const round = (n) => Math.round(n * 10) / 10
  return {
    ...(wrong && { problem: wrong }),
    playing: running(view), ...(!running(view) && clock(view) !== 'FINAL' && { starting: 'the point starts in a few seconds, send your move now and it will wait for the start' }), you: blue ? view.blue : view.red, rival: blue ? view.red : view.blue, first_to: view.goals_to_win,
    clock: clock(view), health: Math.ceil(view.health), arrow: view.arrow, doing: view.activity,
    goal: v.goal, way: way(v.goal, v.rivals), wall: v.wall, free: v.free, rivals: (v.rivals || []).map((r) => ({ ...r, name: 'rival' })), news: (v.news || []).filter((t) => parseInt(t) <= 12), map_from_above: v.map || [], side_view: v.side || []
  }
}
