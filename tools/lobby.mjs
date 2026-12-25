// The waiting lobby: a garden island in front of the field. node tools/lobby.mjs
// Writes the build commands, the plan the director walks by, and the same blocks for the 3D view on the web page.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const at = (p) => fileURLToPath(new URL('../' + p, import.meta.url))
// The number of a block is its place in this list. showcase/public/arena.js draws them in the same order.
const NAMES = ['blue_wool', 'light_blue_wool', 'red_wool', 'orange_wool', 'polished_deepslate', 'polished_blackstone', 'sea_lantern', 'smooth_quartz', 'quartz_block', 'gold_block', 'blue_terracotta', 'red_terracotta', 'cyan_stained_glass', 'orange_stained_glass',
  'grass_block', 'stone_bricks', 'smooth_sandstone', 'azalea_leaves[persistent=true]', 'flowering_azalea_leaves[persistent=true]', 'cherry_leaves[persistent=true]', 'cherry_log', 'water', 'spruce_planks', 'shroomlight', 'hay_block', 'target', 'campfire', 'lantern', 'poppy', 'cornflower', 'dandelion', 'pink_tulip', 'oxeye_daisy', 'short_grass', 'lily_pad', 'bell[attachment=floor,facing=south]', 'spruce_fence', 'moss_block', 'stripped_spruce_log[axis=x]', 'dirt']
const n = (name) => { const i = NAMES.findIndex((b) => b.split('[')[0] === name); if (i < 0) throw Error(name); return i }
const X = -24, Z = 48, W = 49, D = 37, X2 = X + W - 1, Z2 = Z + D - 1, fills = [], late = []
const fill = (a, b, c, d, e, f, name) => fills.push([a, b, c, d, e, f, n(name)]), set = (x, y, z, name) => fill(x, y, z, x, y, z, name)
let seed = 11
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), pick = (l) => l[Math.floor(rnd() * l.length)]
// The plan: . floor, # solid, ~ water, = stepping stone, 1 to 9 a floor that many blocks higher
const plan = Array.from({ length: D }, () => Array(W).fill('.')), mark = (x, z, c) => { if (plan[z - Z]?.[x - X]) plan[z - Z][x - X] = c }
const box = (x, z, x2, z2, c) => { for (let i = x; i <= x2; i++) for (let j = z; j <= z2; j++) mark(i, j, c) }

// ---- the island. It gets smaller towards the bottom, like the two on the field.
for (let i = 0; i < 7; i++) fill(X + i * 3, 78 - i * 2, Z + i * 2, X2 - i * 3, 79 - i * 2, Z2 - i * 2, i === 0 ? 'dirt' : i % 2 ? 'polished_blackstone' : 'polished_deepslate')
fill(-5, 63, 62, 5, 65, 70, 'light_blue_wool')
fill(-2, 62, 64, 2, 62, 68, 'sea_lantern')
fill(X, 79, Z, X2, 79, Z2, 'smooth_quartz')
fill(X + 1, 79, Z + 1, X2 - 1, 79, Z2 - 1, 'grass_block')

// ---- ways: a wide one from the gate to the window, and a round place in the middle
const path = (x, z, x2, z2) => fill(x, 79, z, x2, 79, z2, 'smooth_sandstone')
fill(-2, 79, 49, 2, 79, 83, 'stone_bricks'); path(-1, 49, 1, 83)
for (let z = 60; z <= 72; z++) for (let x = -6; x <= 6; x++) { const d = Math.hypot(x, z - 66); if (d < 6.4) set(x, 79, z, d > 5.3 ? 'stone_bricks' : (x + z) % 2 ? 'smooth_quartz' : 'smooth_sandstone') }
path(-22, 68, -6, 69); path(6, 66, 7, 67); path(-4, 57, 16, 58); path(-14, 55, -2, 56); path(-13, 70, -12, 74); path(-20, 74, -3, 75)

// ---- the fountain
fill(-2, 80, 64, 2, 80, 68, 'quartz_block'); fill(-1, 80, 65, 1, 80, 67, 'water'); fill(0, 80, 66, 0, 82, 66, 'quartz_block'); set(0, 83, 66, 'sea_lantern')
box(-2, 64, 2, 68, '#')

// ---- the garden: a pond with an island, stepping stones, trees and beds
const pond = (x, z) => ((x + 14) / 6.7) ** 2 + ((z - 63) / 4.4) ** 2 < 1, isle = (x, z) => Math.abs(x + 14) <= 1 && Math.abs(z - 63) <= 1
for (let z = 57; z <= 69; z++) for (let x = -23; x <= -5; x++) if (pond(x, z) && !isle(x, z)) {
  fill(x, 77, z, x, 77, z, 'moss_block')
  if (z === 63 && (x === -11 || x === -9)) fill(x, 78, z, x, 79, z, 'stone_bricks'), mark(x, z, '=')
  else fill(x, 78, z, x, 79, z, 'water'), mark(x, z, '~'), z !== 63 && rnd() < 0.13 && late.push([x, 80, z, x, 80, z, n('lily_pad')])
}
mark(-13, 63, '='); mark(-7, 63, '=')
fill(-15, 79, 62, -13, 79, 64, 'moss_block')
const tree = (x, z, h, r) => {
  fill(x, 80, z, x, 80 + h, z, 'cherry_log'); mark(x, z, '#')
  for (let y = -1; y <= 2; y++) for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const d = Math.hypot(i, j, y * 1.7); if (d < r + rnd() * 0.7 && (i || j || y > 0)) set(x + i, 80 + h + y, z + j, 'cherry_leaves') }
}
tree(-14, 62, 3, 1.7); tree(-21, 57, 5, 3); tree(-6, 52, 5, 2.8); tree(-21, 80, 5, 3); tree(8, 82, 4, 2.2)
const FLOWERS = ['poppy', 'cornflower', 'dandelion', 'pink_tulip', 'oxeye_daisy']
// Two full beds. The third one is empty: every guard may plant there.
const bed = (x, z, x2, z2, planted) => { fill(x, 79, z, x2, 79, z2, 'moss_block'); if (planted) for (let i = x; i <= x2; i++) for (let j = z; j <= z2; j++) set(i, 80, j, FLOWERS[(planted + (j - z) + ((i - x) >> 1)) % 5]) }
bed(-22, 70, -15, 73, 1); bed(-23, 58, -22, 67, 3)
const free = [-11, 70, -4, 73]
bed(...free)
for (const [x, z, x2] of [[-10, 77, -4], [-23, 52, -22], [3, 74, 4], [3, 80, 4]]) for (let i = x; i <= x2; i++) set(i, 80, z, pick(FLOWERS))

// ---- the camp fire
for (let z = 76; z <= 82; z++) for (let x = -18; x <= -12; x++) if (Math.hypot(x + 15, z - 79) < 3.4) set(x, 79, z, 'stone_bricks')
set(-15, 80, 79, 'campfire'); mark(-15, 79, '#')
for (const [x, z, x2, z2] of [[-18, 78, -18, 80], [-16, 76, -14, 76]]) fill(x, 80, z, x2, 80, z2, 'stripped_spruce_log'), box(x, z, x2, z2, '#')

// ---- the stage
for (let x = -21; x <= -13; x++) for (let z = 51; z <= 54; z++) set(x, 80, z, ['blue_wool', 'light_blue_wool', 'red_wool', 'orange_wool', 'sea_lantern'][(x + z * 2 + 60) % 5]), mark(x, z, '1')
fill(-22, 80, 50, -12, 83, 50, 'spruce_planks'); fill(-20, 81, 50, -14, 82, 50, 'red_wool'); box(-22, 50, -12, 50, '#')
for (const x of [-22, -12]) set(x, 84, 50, 'shroomlight')

// ---- the yard with its targets
fill(4, 79, 52, 16, 79, 59, 'stone_bricks'); path(6, 53, 14, 57)
fill(16, 80, 52, 16, 83, 58, 'hay_block'); box(16, 52, 16, 58, '#')
for (const z of [53, 55, 57]) set(15, 81, z, 'target'), set(15, 80, z, 'spruce_fence'), mark(15, z, '#')
fill(6, 79, 53, 6, 79, 57, 'gold_block')

// ---- the lookout: steps go up around a stone core
fill(18, 79, 52, 23, 79, 59, 'stone_bricks')
fill(19, 80, 54, 21, 86, 56, 'stone_bricks'); box(19, 54, 21, 56, '7')
;[[18, 57], [19, 57], [20, 57], [21, 57], [22, 57], [22, 56]].forEach(([x, z], i) => { fill(x, 80, z, x, 80 + i, z, i % 2 ? 'smooth_sandstone' : 'stone_bricks'); mark(x, z, String(i + 1)) })
for (const [x, z] of [[18, 53], [22, 53]]) fill(x, 80, z, x, 87, z, 'cherry_log'), set(x, 88, z, 'lantern'), mark(x, z, '#')
box(18, 54, 18, 56, '#'); fill(18, 80, 54, 18, 80, 56, 'flowering_azalea_leaves'); box(19, 53, 21, 53, '#'); fill(19, 80, 53, 21, 80, 53, 'flowering_azalea_leaves'); box(22, 54, 22, 55, '#'); fill(22, 80, 54, 22, 80, 55, 'flowering_azalea_leaves')
set(20, 87, 54, 'bell'); mark(20, 54, '#')

// ---- the labyrinth: 6 by 6 rooms between hedges, 2 blocks wide, with gold in the middle
const N = 6, X0 = 5, Z0 = 62, open = new Set(), key = (a, b) => [a, b].map((p) => p.join()).sort().join('|'), seen = new Set(['0,0']), stack = [[0, 0]]
while (stack.length) {
  const [a, b] = stack.at(-1), next = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, j]) => [a + i, b + j]).filter(([i, j]) => i >= 0 && j >= 0 && i < N && j < N && !seen.has(`${i},${j}`))
  if (!next.length) { stack.pop(); continue }
  const to = pick(next)
  open.add(key([a, b], to)); seen.add(to.join()); stack.push(to)
}
for (let i = 0; i < 4; i++) { const a = Math.floor(rnd() * 5), b = Math.floor(rnd() * 5); open.add(key([a, b], rnd() < 0.5 ? [a + 1, b] : [a, b + 1])) }
for (const a of [2, 3]) open.add(key([a, 2], [a, 3])), open.add(key([2, a], [3, a]))
const hedge = (x, z) => { mark(x, z, '#'); for (const y of [80, 81]) set(x, y, z, rnd() < 0.22 ? 'flowering_azalea_leaves' : 'azalea_leaves') }
fill(X0, 79, Z0, X0 + 18, 79, Z0 + 18, 'moss_block')
for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
  const x = X0 + i * 3, z = Z0 + j * 3
  if (!(i === 3 && j === 3)) hedge(x, z)
  // Ways in: from the round place, and from the yard.
  if (i < N && !(j === 0 && i === 4) && (j === 0 || j === N || !open.has(key([i, j - 1], [i, j])))) hedge(x + 1, z), hedge(x + 2, z)
  if (j < N && !(i === 0 && j === 1) && (i === 0 || i === N || !open.has(key([i - 1, j], [i, j])))) hedge(x, z + 1), hedge(x, z + 2)
}
fill(X0 + 7, 79, Z0 + 7, X0 + 11, 79, Z0 + 11, 'gold_block')
for (const [i, j] of [[0, 0], [18, 0], [0, 18], [18, 18]]) set(X0 + i, 82, Z0 + j, 'lantern')

// ---- the edge: a low hedge with lamps, and glass where the field is
for (let i = 0; i < W; i++) for (const z of [Z, Z2]) { mark(X + i, z, '#'); set(X + i, 80, z, z === Z ? 'cyan_stained_glass' : rnd() < 0.3 ? 'flowering_azalea_leaves' : 'azalea_leaves') }
for (let j = 1; j < D - 1; j++) for (const x of [X, X2]) { mark(x, Z + j, '#'); set(x, 80, Z + j, rnd() < 0.3 ? 'flowering_azalea_leaves' : 'azalea_leaves') }
for (const [x, z] of [[X, Z], [X2, Z], [X, Z2], [X2, Z2], [X, 60], [X, 72], [X2, 60], [X2, 72], [-12, Z2], [12, Z2]]) fill(x, 80, z, x, 82, z, 'stone_bricks'), set(x, 83, z, 'lantern')
for (const x of [-3, 3]) for (const z of [59, 73, 78]) set(x, 80, z, 'spruce_fence'), set(x, 81, z, 'lantern'), mark(x, z, '#')

// ---- the gate where everybody comes in
for (const x of [-4, 4]) fill(x, 80, 83, x, 85, 83, 'cherry_log'), mark(x, 83, '#')
fill(-5, 86, 83, 5, 86, 83, 'cherry_log'); fill(-4, 87, 83, 4, 87, 83, 'cherry_leaves'); for (const x of [-2, 2]) set(x, 85, 83, 'lantern')

// ---- the name, in letters of light over the window. It reads from the garden.
const LETTERS = { L: ['#...', '#...', '#...', '#...', '####'], O: ['.##.', '#..#', '#..#', '#..#', '.##.'], B: ['###.', '#..#', '###.', '#..#', '###.'], Y: ['#...#', '.#.#.', '..#..', '..#..', '..#..'] }
fill(-13, 80, 49, -13, 91, 49, 'polished_blackstone'); fill(13, 80, 49, 13, 91, 49, 'polished_blackstone'); fill(-13, 85, 49, 13, 85, 49, 'polished_blackstone'); fill(-13, 92, 49, 13, 92, 49, 'polished_blackstone')
for (const x of [-13, 13]) set(x, 93, 49, 'sea_lantern'), mark(x, 49, '#')
let left = -12
for (const c of 'LOBBY') { LETTERS[c].forEach((r, y) => [...r].forEach((p, x) => p === '#' && set(left + x, 90 - y + 1, 49, 'shroomlight'))); left += LETTERS[c][0].length + 1 }

const places = {
  gate: { x: 0, z: 81, is: 'the arch where you came in' },
  fountain: { x: 0, z: 70, is: 'the round place in the middle, with water and a light' },
  garden: { x: -12, z: 72, is: 'flower beds and cherry trees. There is an empty bed for your own flowers' },
  pond: { x: -13, z: 64, is: 'a small island under a cherry tree. You jump over stepping stones to get there' },
  fire: { x: -14, z: 80, is: 'a camp fire with logs around it, good for a talk' },
  stage: { x: -17, z: 53, is: 'a stage with coloured lights, made for dancing' },
  yard: { x: 6, z: 55, is: 'the shooting line, with three targets' },
  tower: { x: 20, z: 55, is: 'the top of the lookout, with the alarm bell and a view of everything' },
  gold: { x: 14, z: 71, is: 'the gold floor in the middle of the hedge labyrinth' },
  window: { x: 0, z: 51, is: 'the glass edge under the big letters, with a view of the field' },
}
// Only the last block of each place counts. Water and flowers come after what holds them.
const cells = new Map(), order = [...fills, ...late]
for (const [a, b, c, d, e, f, t] of order) for (let y = b; y <= e; y++) for (let z = c; z <= f; z++) for (let x = a; x <= d; x++) cells.set(`${x},${y},${z}`, t)
const soft = new Set(['water', 'poppy', 'cornflower', 'dandelion', 'pink_tulip', 'oxeye_daisy', 'short_grass', 'lily_pad', 'lantern', 'campfire', 'bell'].map(n)), runs = [[], []], left2 = new Set(cells.keys())
for (const k of [...cells.keys()].sort((p, q) => { const [a, b, c] = p.split(',').map(Number), [d, e, f] = q.split(',').map(Number); return b - e || c - f || a - d })) {
  if (!left2.has(k)) continue
  const [x, y, z] = k.split(',').map(Number), t = cells.get(k), has = (i, j, l) => left2.has(`${i},${j},${l}`) && cells.get(`${i},${j},${l}`) === t
  let a = x, c = z, b = y
  while (has(a + 1, y, z)) a++
  const row = (l, j) => { for (let i = x; i <= a; i++) if (!has(i, j, l)) return false; return true }
  while (row(c + 1, y)) c++
  const sheet = (j) => { for (let l = z; l <= c; l++) if (!row(l, j)) return false; return true }
  while (sheet(b + 1)) b++
  for (let i = x; i <= a; i++) for (let j = y; j <= b; j++) for (let l = z; l <= c; l++) left2.delete(`${i},${j},${l}`)
  runs[soft.has(t) ? 1 : 0].push([x, y, z, a, b, c, t])
}
const build = [...runs[0], ...runs[1]], rows = plan.map((r) => r.join(''))
writeFileSync(at('live/lobby.json'), JSON.stringify({ x: X, z: Z, y: 80, places, bed: free, names: NAMES, rows, blocks: build.filter((f) => f[4] >= 80) }).replace(/"rows":\[/, '"rows":[\n').replace(/","(?=[.#])/g, '",\n"').replace(',"blocks"', ',\n"blocks"').replace(',"places"', ',\n"places"') + '\n')
writeFileSync(at('live/pack/data/mx/function/live/lobby.mcfunction'), `# The waiting lobby. Generated by tools/lobby.mjs.
execute unless loaded -24 80 48 run return run schedule function mx:live/lobby 1s replace
execute unless loaded 24 80 84 run return run schedule function mx:live/lobby 1s replace
fill -24 80 48 24 93 84 minecraft:air
fill -24 62 48 24 79 84 minecraft:air
kill @e[type=minecraft:item]
${build.map(([a, b, c, d, e, f, t]) => `fill ${a} ${b} ${c} ${d} ${e} ${f} minecraft:${NAMES[t]}`).join('\n')}
kill @e[type=minecraft:item]
`)
const file = at('showcase/public/map.txt'), old = readFileSync(file, 'utf8').trim().split('\n').filter((l) => Number(l.split(' ')[2]) < 40)
writeFileSync(file, [...old, ...build.map((f) => f.join(' '))].join('\n') + '\n')
console.log(rows.join('\n'), build.length, 'commands')
