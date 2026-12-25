// The waiting lobby: where defenders walk until an attacker comes. The layout comes from tools/lobby.mjs.
import { readFileSync } from 'node:fs'

const L = JSON.parse(readFileSync(new URL('./lobby.json', import.meta.url), 'utf8')), SIZE = L.rows.length
export const PLACES = L.places
const free = (x, z) => L.rows[z - L.z]?.[x - L.x] === '.'
const block = (p) => [Math.floor(p[0]), Math.floor(p[2] ?? p[1])]

/** The shortest way between two blocks, as the corners to walk by. null when there is none. */
export function route(from, to) {
  if (!free(...from) || !free(...to)) return null
  const key = (x, z) => x + ',' + z, came = new Map([[key(...from), null]]), queue = [from]
  for (const [x, z] of queue) {
    if (x === to[0] && z === to[1]) break
    for (const [dx, dz] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) if (free(x + dx, z + dz) && !came.has(key(x + dx, z + dz))) came.set(key(x + dx, z + dz), [x, z]), queue.push([x + dx, z + dz])
  }
  if (!came.has(key(...to))) return null
  const way = []
  for (let p = to; p; p = came.get(key(...p))) way.unshift(p)
  // Only the corners matter. The first point puts the player on the middle of its own block.
  return way.filter((p, i) => i === 0 || i === way.length - 1 || way[i - 1][0] - p[0] !== p[0] - way[i + 1][0] || way[i - 1][1] - p[1] !== p[1] - way[i + 1][1]).map(([x, z]) => [x + 0.5, z + 0.5])
}
export const toPlace = (pos, name) => (Object.hasOwn(PLACES, name) ? route(block(pos), [PLACES[name].x, PLACES[name].z]) : null)

/** A straight walk, up and right on the map. It ends in front of the first wall. */
export function straight(pos, up, right) {
  const [x, z] = block(pos), n = Math.min(20, Math.round(Math.hypot(up, right)))
  let end = null
  for (let i = 1; i <= n; i++) {
    const p = [Math.round(x + (right * i) / n), Math.round(z - (up * i) / n)], last = end || [x, z]
    // Never cut a corner between two walls.
    if (!free(...p) || (p[0] !== last[0] && p[1] !== last[1] && (!free(p[0], last[1]) || !free(last[0], p[1])))) break
    end = p
  }
  return end && [[x + 0.5, z + 0.5], [end[0] + 0.5, end[1] + 0.5]]
}
/** Somewhere to stroll to: a named place now and then, else a few steps away. */
export function somewhere(pos, rnd = Math.random) {
  const names = Object.keys(PLACES)
  if (rnd() < 0.5) return toPlace(pos, names[Math.floor(rnd() * names.length)])
  for (let i = 0; i < 30; i++) {
    const p = [L.x + 1 + Math.floor(rnd() * (SIZE - 2)), L.z + 1 + Math.floor(rnd() * (SIZE - 2))]
    if (free(...p)) return route(block(pos), p)
  }
  return null
}
export const whereabouts = (pos) => {
  const [x, z] = block(pos), near = Object.entries(PLACES).map(([n, p]) => [n, Math.abs(p.x - x) + Math.abs(p.z - z)]).sort((a, b) => a[1] - b[1])[0]
  return near[1] <= 2 ? `at the ${near[0]}` : `near the ${near[0]}`
}
/** The whole lobby from above. @ is the reader, o is somebody else, a letter is a named place. */
export function map(pos, others = []) {
  const grid = L.rows.map((r) => r.split('')), set = (x, z, c) => grid[z - L.z]?.[x - L.x] && (grid[z - L.z][x - L.x] = c)
  for (const [name, p] of Object.entries(PLACES)) set(p.x, p.z, { gate: 'G', gold: '$', window: 'W', garden: 'N', tower: 'T' }[name])
  for (const p of others) set(...block(p), 'o')
  set(...block(pos), '@')
  return grid.map((r) => r.join('')).join('\n')
}
