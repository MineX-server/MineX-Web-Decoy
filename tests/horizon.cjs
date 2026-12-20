'use strict'
// A real Horizon window and five Rust players. Run on an empty local arena.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { setTimeout: sleep } = require('node:timers/promises')
const { play } = require('../client/launch.cjs')

async function check(game) {
  fs.mkdirSync('build/tests', { recursive: true })
  const state = async () => (await game.command('state')).player
  await sleep(1800)
  const start = await state()
  assert.equal(start.position[0], -33.5, 'Expected the Blue spawn')
  const deadline = Date.now() + 24000
  while ((await state()).fov_modifier < 0.9 && Date.now() < deadline) await sleep(300)
  await sleep(400)
  await game.command('key w down')
  await sleep(3700)
  await game.command('key w up')
  const runner = await state()
  assert.ok(runner.position[0] > start.position[0] + 5, 'The player could not leave spawn')
  fs.writeFileSync('build/tests/horizon.png', await game.screenshot())
  await game.command('chat /trigger mx set 3')
  await sleep(1100)
  assert.equal((await state()).flying, true, 'Expected spectator mode')
  await game.command('chat /trigger mx set 9')
  await sleep(1400)
  fs.writeFileSync('build/tests/follow.png', await game.screenshot())
  await game.command('chat /trigger mx set 4')
  await sleep(1100)
  const end = await state()
  assert.ok(end.flying && end.position[1] > 84, 'Expected wide camera')
  console.log('Horizon player, movement, spectator and wide camera passed.')
}
play('blue', '3', undefined, check).catch((e) => {
  console.error(e)
  process.exitCode = 1
})
