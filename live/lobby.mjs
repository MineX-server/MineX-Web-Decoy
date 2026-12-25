// The waiting lobby: the garden where defenders are until an attacker comes. The layout comes from tools/lobby.mjs.
// Each arena has its own copy, because guards plant flowers and open walls in it.
import { readFileSync } from 'node:fs'

const L = JSON.parse(readFileSync(new URL('./lobby.json', import.meta.url), 'utf8')), W = L.rows[0].length, D = L.rows.length
export const PLACES = L.places
export const NAMES = L.names
export const number = (name) => NAMES.findIndex((n) => n.split('[')[0] === name)
const BASE = new Map(), id = (x, y, z) => `${x},${y},${z}`
for (const [a, b, c, d, e, f, t] of L.blocks) for (let x = a; x <= d; x++) for (let y = b; y <= e; y++) for (let z = c; z <= f; z++) BASE.set(id(x, y, z), t)
const block = (p) => [Math.floor(p[0]), Math.floor(p[2] ?? p[1])]
const WATER = number('water'), GROWS = 4 * 60000
export const SIGNS = Object.fromEntries(Object.keys(PLACES).map((n, i) => [n, 'ABCDEFGHIJKLM'[i]]))

export class Lobby {
  constructor() {
    Object.assign(this, { edits: new Map(), over: new Map(), version: 0, fx: [], fxn: 0, best: null, flowers: [] })
  }
  cell(x, z) {
    return this.over.get(x + ',' + z)?.glyph ?? L.rows[z - L.z]?.[x - L.x] ?? ' '
  }
  /** How high one stands here, or null where nobody can stand. */
  high(x, z) {
    const c = this.cell(x, z)
    return c === '.' || c === '=' ? 0 : c >= '1' && c <= '9' ? Number(c) : null
  }
  free(x, z) {
    return this.high(x, z) !== null
  }
  /** Where one can go from here in one step or one jump. */
  next(x, z) {
    const out = [], h = this.high(x, z)
    for (const [dx, dz] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
      const to = this.high(x + dx, z + dz)
      if (to !== null && to - h <= 1 && h - to <= 2) out.push([x + dx, z + dz])
      else if (this.cell(x, z) === '=' && this.cell(x + dx, z + dz) === '~' && this.cell(x + 2 * dx, z + 2 * dz) === '=') out.push([x + 2 * dx, z + 2 * dz])
    }
    return out
  }
  /** The shortest way between two blocks, as the corners to walk by. null when there is none. */
  route(from, to) {
    if (!this.free(...from)) from = this.near(from) || from
    if (!this.free(...from) || !this.free(...to)) return null
    const key = (x, z) => x + ',' + z, came = new Map([[key(...from), null]]), queue = [from]
    for (const [x, z] of queue) {
      if (x === to[0] && z === to[1]) break
      for (const p of this.next(x, z)) if (!came.has(key(...p))) came.set(key(...p), [x, z]), queue.push(p)
    }
    if (!came.has(key(...to))) return null
    const way = [], turn = (a, b) => Math.sign(b[0] - a[0]) + ',' + Math.sign(b[1] - a[1])
    for (let p = to; p; p = came.get(key(...p))) way.unshift(p)
    // Only the corners matter. The first point puts the player on the middle of its own block.
    return way.filter((p, i) => i === 0 || i === way.length - 1 || turn(way[i - 1], p) !== turn(p, way[i + 1])).map(([x, z]) => [x + 0.5, z + 0.5])
  }
  near([x, z]) {
    for (let r = 1; r < 4; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (this.free(x + i, z + j)) return [x + i, z + j]
    return null
  }
  toPlace(pos, name) {
    return Object.hasOwn(PLACES, name) ? this.route(block(pos), [PLACES[name].x, PLACES[name].z]) : null
  }
  /** A straight walk, up and right on the map. It ends in front of the first wall. */
  straight(pos, up, right) {
    const [x, z] = block(pos), n = Math.min(24, Math.round(Math.hypot(up, right)))
    let end = null
    for (let i = 1; i <= n; i++) {
      const p = [Math.round(x + (right * i) / n), Math.round(z - (up * i) / n)], last = end || [x, z], step = Math.abs((this.high(...p) ?? 99) - (this.high(...last) ?? 0))
      // Never cut a corner between two walls.
      if (step > 1 || (p[0] !== last[0] && p[1] !== last[1] && (!this.free(p[0], last[1]) || !this.free(last[0], p[1])))) break
      end = p
    }
    return end && [[x + 0.5, z + 0.5], [end[0] + 0.5, end[1] + 0.5]]
  }
  /** Somewhere to stroll to: a named place now and then, else a few steps away. */
  somewhere(pos, rnd = Math.random) {
    const names = Object.keys(PLACES)
    if (rnd() < 0.5) return this.toPlace(pos, names[Math.floor(rnd() * names.length)])
    for (let i = 0; i < 30; i++) {
      const p = [L.x + 1 + Math.floor(rnd() * (W - 2)), L.z + 1 + Math.floor(rnd() * (D - 2))]
      if (this.free(...p)) return this.route(block(pos), p)
    }
    return null
  }
  /** A few steps, but always around the place where a guard was sent. */
  around(pos, home, rnd = Math.random) {
    const from = block(pos), h = this.high(...from)
    for (let i = 0; i < 12; i++) {
      const p = [home[0] + Math.floor(rnd() * 5) - 2, home[1] + Math.floor(rnd() * 5) - 2]
      if (this.high(...p) !== h || (p[0] === from[0] && p[1] === from[1])) continue
      const way = this.route(from, p)
      if (way && way.length <= 4) return way
    }
    return null
  }
  whereabouts(pos) {
    const [x, z] = block(pos), near = Object.entries(PLACES).map(([n, p]) => [n, Math.hypot(p.x - x, p.z - z)]).sort((a, b) => a[1] - b[1])[0]
    return near[1] <= 3 ? `at the ${near[0]}` : `on the way, ${Math.round(near[1])} blocks from the ${near[0]}`
  }
  /** The whole lobby from above. @ is the reader, o is somebody else, a letter is a named place. */
  map(pos, others = []) {
    const grid = Array.from({ length: D }, (_, j) => Array.from({ length: W }, (_, i) => this.cell(L.x + i, L.z + j).replace(/[1-9]/, '^'))), set = (x, z, c) => grid[z - L.z]?.[x - L.x] && (grid[z - L.z][x - L.x] = c)
    for (const [name, p] of Object.entries(PLACES)) set(p.x, p.z, SIGNS[name])
    for (const p of others) set(...block(p), 'o')
    set(...block(pos), '@')
    return grid.map((r) => r.join('')).join('\n')
  }

  // ---- things that change
  put(x, y, z, t) {
    const k = id(x, y, z)
    if ((BASE.get(k) ?? -1) === t) this.edits.delete(k)
    else this.edits.set(k, t)
    this.version++
  }
  get blocks() {
    return [...this.edits].map(([k, t]) => [...k.split(',').map(Number), t])
  }
  /** Something to see and hear for whoever watches. */
  show(kind, ...more) {
    this.fx.push({ at: Date.now(), row: [++this.fxn, kind, ...more] })
    if (this.fx.length > 12) this.fx.shift()
  }
  get news() {
    const now = Date.now()
    return this.fx.filter((f) => now - f.at < 1500).map((f) => f.row)
  }
  /** The solid block closest to a player, on one side if it asked for one. */
  wall(pos, side) {
    const [x, z] = block(pos), dirs = { up: [0, -1], down: [0, 1], right: [1, 0], left: [-1, 0] }, use = Object.hasOwn(dirs, side || '') ? [dirs[side]] : Object.values(dirs)
    for (const r of [1, 2, 3]) for (const [dx, dz] of use) if (this.cell(x + dx * r, z + dz * r) === '#') return [x + dx * r, z + dz * r]
    return null
  }
  /** Opens a wall. It grows back by itself. Returns the commands for the game, or null when it does not give in. */
  open(x, z) {
    const mine = this.over.get(x + ',' + z), parts = [80, 81].map((y) => [y, this.edits.get(id(x, y, z)) ?? BASE.get(id(x, y, z)) ?? -1])
    if (this.cell(x, z) !== '#' || parts.some(([, t]) => t === WATER)) return null
    // Water would run out next to these.
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => BASE.get(id(x + i, 80, z + j)) === WATER)) return null
    if (mine) this.over.delete(x + ',' + z)
    else this.over.set(x + ',' + z, { glyph: '.', until: Date.now() + GROWS, was: parts })
    const what = parts.find(([, t]) => t >= 0)?.[1] ?? 0
    for (const [y] of parts) this.put(x, y, z, -1)
    this.show('break', x + 0.5, 81, z + 0.5, what)
    return [`fill ${x} 80 ${z} ${x} 81 ${z} minecraft:air`, `playsound minecraft:block.azalea_leaves.break block @a ${x} 81 ${z} 1 0.8`, `particle minecraft:block{block_state:"minecraft:${NAMES[what].split('[')[0]}"} ${x + 0.5} 81 ${z + 0.5} 0.3 0.5 0.3 0.1 40`]
  }
  /** Puts two planks on free ground next to a player. */
  close(pos, side, taken) {
    const [x, z] = block(pos), dirs = { up: [0, -1], down: [0, 1], right: [1, 0], left: [-1, 0] }, use = Object.hasOwn(dirs, side || '') ? [dirs[side]] : Object.values(dirs), named = Object.values(PLACES)
    const spot = use.map(([i, j]) => [x + i, z + j]).find(([a, b]) => this.cell(a, b) === '.' && !this.over.has(a + ',' + b) && !named.some((p) => p.x === a && p.z === b) && !taken.some((p) => Math.abs(p[0] - a - 0.5) < 0.9 && Math.abs(p[2] - b - 0.5) < 0.9))
    if (!spot || [...this.over.values()].filter((o) => o.glyph === '#').length >= 30) return null
    const [a, b] = spot, t = number('spruce_planks')
    this.over.set(a + ',' + b, { glyph: '#', until: Date.now() + GROWS, was: [80, 81].map((y) => [y, this.edits.get(id(a, y, b)) ?? BASE.get(id(a, y, b)) ?? -1]) })
    for (const y of [80, 81]) this.put(a, y, b, t)
    return [`fill ${a} 80 ${b} ${a} 81 ${b} minecraft:spruce_planks`, `playsound minecraft:block.wood.place block @a ${a} 81 ${b}`]
  }
  /** Closes what was opened a while ago, never on top of somebody. */
  heal(bodies) {
    const out = []
    for (const [k, o] of this.over) {
      const [x, z] = k.split(',').map(Number)
      if (Date.now() < o.until || bodies.some((p) => Math.hypot(p[0] - x - 0.5, p[2] - z - 0.5) < 1.6)) continue
      this.over.delete(k)
      for (const [y, t] of o.was) this.put(x, y, z, t), out.push(`setblock ${x} ${y} ${z} minecraft:${t < 0 ? 'air' : NAMES[t]}`)
    }
    return out
  }
  /** The next free place in the bed that belongs to the guards. When it is full, the oldest flower makes room. */
  bed(pos) {
    const [a, b, c, d] = L.bed, all = []
    for (let x = a; x <= c; x++) for (let z = b; z <= d; z++) if (this.cell(x, z) === '.') all.push([x, z])
    const empty = all.filter(([x, z]) => !this.edits.has(id(x, 80, z))).sort((p, q) => Math.hypot(p[0] - pos[0], p[1] - pos[2]) - Math.hypot(q[0] - pos[0], q[1] - pos[2]))
    return empty[0] || this.flowers.shift() || null
  }
  plant(x, z, name) {
    this.put(x, 80, z, number(name))
    this.flowers.push([x, z])
    this.show('plant', x + 0.5, 80.3, z + 0.5)
    return [`setblock ${x} 80 ${z} minecraft:${name}`, `playsound minecraft:block.grass.place block @a ${x} 80 ${z}`]
  }
}
