'use strict'
const { openClient } = require('./session.cjs')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { existsSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { setTimeout: sleep } = require('node:timers/promises')
const C = { blue: 1, red: 2, watch: 4 }
const bin = join(__dirname, '..', 'agents', 'mx-agents')

async function play(mode, arg, camera, verify) {
  const capture = mode === '--capture'
  const n = Number(arg || 3)
  if (capture) {
    if (!arg?.endsWith('.png') || existsSync(arg)) throw Error('Choose a new .png path.')
    if (camera && !/^[4-8]$/.test(camera)) throw Error('Use camera 4 through 8.')
  } else if (!Object.hasOwn(C, mode) || !Number.isInteger(n) || n < 1 || n > 4) {
    throw Error('Select blue, red or watch and a team size from one to four.')
  }
  if (!capture && !existsSync(bin)) throw Error('Build the clients with agents/build.sh first.')
  const game = openClient(capture ? 'CameraMX' : 'GuestMX', capture, !capture)
  let bots
  let closed = false
  async function close() {
    if (closed) return
    closed = true
    if (bots?.stdin) bots.stdin.end()
    await game.close()
  }
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
  try {
    await game.ready()
    await sleep(1400)
    const selection = capture ? Number(camera || 4) : C[mode]
    // Move the remote camera once so Horizon has applied the spectator field of view.
    if (selection === 4) {
      await game.command('chat /trigger mx set 5')
      await sleep(850)
    }
    const response = await game.command('chat /trigger mx set ' + selection)
    if (response.ok !== true) throw Error('Unable to select team or camera.')
    if (capture) {
      await sleep(1200)
      await game.command('key f1 tap')
      await sleep(600)
      writeFileSync(arg, await game.screenshot(), { flag: 'wx' })
      console.log(arg)
      return
    }
    const blue = n - Number(mode === 'blue')
    const red = n - Number(mode === 'red')
    bots = spawn(bin, ['--auto', '--repeat', '--blue', String(blue), '--red', String(red)], {
      stdio: ['pipe', 'inherit', 'inherit']
    })
    const error = once(bots, 'exit').then(([code]) => {
      if (!closed && code !== 0) throw Error('Failed to form the practice teams.')
    })
    console.log(
      'MineX Web Decoy · ' +
        mode +
        ' · ' +
        n +
        ' vs ' +
        n +
        '\nReach the opposing goal. The sidebar shows how many wins it takes. Press T to open chat.'
    )
    await Promise.race([verify ? verify(game) : game.done, error])
  } finally {
    await close()
  }
}
module.exports = { play }
if (require.main === module)
  play(...process.argv.slice(2, 5)).catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
