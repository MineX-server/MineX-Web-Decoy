'use strict'
// One ordinary Horizon client, one invited controller and one read-only browser.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync, spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const { setTimeout: sleep } = require('node:timers/promises')
const { chromium } = require('playwright')
const { openClient } = require('../client/session.cjs')

const launcher = path.resolve(__dirname, '../arena.sh')
const base = 'http://127.0.0.1:' + (process.env.MX_WEB_PORT || 17844)
async function invite() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mx-test-'))
  const file = path.join(dir, 'red.json')
  let proc
  try {
    execFileSync(launcher, ['invite', 'red', file], { stdio: 'ignore' })
    proc = spawn(launcher, ['invited-mcp', file], { stdio: ['pipe', 'pipe', 'inherit'] })
  } catch (e) {
    fs.rmSync(dir, { force: true, recursive: true })
    throw e
  }
  const done = new Promise((resolve) => proc.once('exit', resolve))
  const lines = createInterface({ input: proc.stdout })[Symbol.asyncIterator]()
  let seq = 0
  async function rpc(method, params, notify = false) {
    const message = { jsonrpc: '2.0', method, params }
    if (!notify) message.id = ++seq
    proc.stdin.write(JSON.stringify(message) + '\n')
    if (notify) return
    const line = await Promise.race([lines.next(), sleep(14000, undefined, { ref: false })])
    assert.ok(line?.value, 'No response from the invited seat')
    const reply = JSON.parse(line.value)
    assert.equal(reply.id, seq)
    assert.ok(reply.result, 'Unexpected MCP error')
    return reply.result
  }
  async function tool(name, args = {}) {
    const result = await rpc('tools/call', { name, arguments: args })
    assert.equal(result.isError, false, result.content[0].text)
    return JSON.parse(result.content[0].text)
  }
  return {
    async start() {
      await rpc('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'mixed', version: '1' }
      })
      await rpc('notifications/initialized', {}, true)
    },
    async waitFor(test, ms) {
      const deadline = Date.now() + ms
      while (Date.now() < deadline) {
        const obs = await tool('minex_observe')
        if (test(obs)) return obs
        await sleep(420)
      }
      throw Error('The agent did not see the expected game state.')
    },
    move: () => tool('minex_act', { kind: 'move_to', id: 'midfield', x: 2.5, z: 0.5 }),
    async close() {
      proc.stdin.end()
      await Promise.race([done, sleep(2500, undefined, { ref: false })])
      if (proc.exitCode === null) proc.kill('SIGTERM')
      fs.rmSync(dir, { force: true, recursive: true })
    }
  }
}
async function test() {
  fs.mkdirSync('build/tests', { recursive: true })
  const status = await (await fetch(base + '/status')).json()
  assert.ok(status.live, 'Start the broadcast before this test.')
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME || '/usr/bin/chromium'
  })
  let player, red
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1040 } })
    page.setDefaultTimeout(12000)
    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === base ? route.continue() : route.abort()
    )
    page.on('pageerror', (e) => console.warn('Page error', e.message))
    page.on('response', (r) => {
      if (r.status() >= 400) console.warn(r.status(), new URL(r.url()).pathname)
    })
    await page.goto(base + '/watch')
    await page
      .waitForFunction(() => document.querySelector('video').videoWidth === 1280)
      .catch(async (error) => {
        console.warn(
          'Decoder',
          await page
            .locator('video')
            .evaluate((v) => [v.videoWidth, v.readyState, v.error?.message, v.currentSrc.slice(0, 45)])
        )
        throw error
      })
    player = openClient('Player1', false, true)
    await player.ready()
    await sleep(1300)
    await player.command('chat /trigger mx set 1')
    red = await invite()
    await red.start()
    const start = await red.waitFor((s) => s.active && s.joined, 24000)
    assert.equal(start.agent, 'MxRed1')
    assert.deepEqual(start.opponents, [], 'An out-of-range player was visible')
    assert.equal((await red.move()).ok, true)
    await player.command('key w down')
    try {
      for (let i = 0; i < 40; i++) {
        await sleep(250)
        if ((await player.command('state')).player.position[0] > -4.5) break
      }
    } finally {
      await player.command('key w up')
    }
    const seen = await red.waitFor(
      (s) => s.opponents.some((p) => p[0] === 'Player1') && s.pos[0] < 4,
      10000
    )
    assert.deepEqual(
      seen.opponents.map((p) => p[0]),
      ['Player1']
    )
    assert.ok(seen.opponents[0][1] > -10 && seen.opponents[0][1] < 0)
    fs.writeFileSync('build/tests/mixed-player.png', await player.screenshot())
    const current = await (await fetch(base + '/status')).json()
    assert.equal(current.id, status.id)
    assert.equal(current.stage, 'In play')
    assert.deepEqual(current.score, seen.score)
    const frames = () =>
      page.locator('video').evaluate((v) => v.getVideoPlaybackQuality().totalVideoFrames)
    const first = await frames()
    await sleep(5100)
    assert.ok((await frames()) > first, 'Browser playback stalled')
    assert.equal(await page.locator('#badge').textContent(), 'Live')
    await page.screenshot({ path: 'build/tests/mixed-watch.png', fullPage: true })
    console.log(
      'Player1 and the invited Red agent met at midfield. The camera stayed out of the opponent list. The live viewer matched the score.'
    )
  } finally {
    await Promise.allSettled([red?.close(), player?.close(), browser.close()])
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
