// Lets two of our own AIs play each other and prints what happened. node live/duel.mjs ARENA BLUE RED [SECONDS]
// Styles: pro, fair, plain. A digit picks the seat and with it the plain style: plain1 runs, plain2 guards. BREACH_HOME must hold the secrets.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { Rcon } from './rcon.mjs'
const { Body } = createRequire(import.meta.url)('../web/seats.cjs')
const [n, blue = 'pro', red = 'plain2', seconds = 60] = process.argv.slice(2), base = Number(process.env.BREACH_BASE_PORT || 26100) + Number(n)
const home = process.env.BREACH_HOME, wait = (ms) => new Promise((d) => setTimeout(d, ms))
const rcon = new Rcon(base + 100, readFileSync(home + '/rcon.secret', 'utf8').trim())
const make = async (side, style) => {
  const [, kind, k = '2'] = /^([a-z]+)(\d)?$/.exec(style), name = `Mx${side}${k}`
  const b = new Body(name, ['--auto', '--repeat', ...(kind === 'plain' ? [] : ['--' + kind])], { PATH: process.env.PATH, MX_PORT: String(base), MX_FORWARDING: home + '/forwarding.secret' })
  await b.read()
  return { b, name, side: side.toLowerCase() }
}
const all = [await make('Blue', blue), await make('Red', red)], end = Date.now() + seconds * 1000
let seated = 0, wins = [0, 0], goals = [0, 0], last = [0, 0], samples = 0, wide = 0, strip = ''
const zs = []
while (Date.now() < end) {
  if (Date.now() - seated > 1000) {
    seated = Date.now()
    for (const p of all) await rcon.run(`execute as @a[name=${p.name},tag=!mxGame] run function mx:live/seat_${p.side}`)
  }
  const v = await all[0].b.ask({ t: 'perceive' }), w = await all[1].b.ask({ t: 'perceive' })
  const now = [v.blue, v.red]
  for (const i of [0, 1]) if (now[i] > last[i]) (goals[i] += now[i] - last[i]), now[i] >= v.goals_to_win && wins[i]++
  last = now
  if (v.active && w.active) {
    samples++
    const x = Math.round((v.pos[0] + 34) / 11), y = Math.round((w.pos[0] + 34) / 11)
    if (samples % 6 === 0) strip += `${x}${y}${v.activity[0]} `
    if (Math.abs(v.pos[2] - 0.5) > 1) wide++
    zs.push(v.pos[2])
  }
  await wait(250)
}
const f = async (b) => ((x) => ({ deaths: x.deaths, falls: x.voids, hits: x.hits_attempted, arrows: x.bows_fired }))(await b.ask({ t: 'perceive' }))
console.log(JSON.stringify({ blue, red, goals, matches: wins, blue_stats: await f(all[0].b), red_stats: await f(all[1].b), off_centre: Math.round((100 * wide) / Math.max(1, samples)) + '%' }))
console.log('  positions blue,red (0 home blue, 6 home red):', strip.slice(0, 330))
all.forEach((p) => p.b.close())
rcon.close()
setTimeout(() => process.exit(), 2200)
