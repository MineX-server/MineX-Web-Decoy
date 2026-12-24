'use strict'
const { chromium } = require('playwright')
const { strict: assert } = require('node:assert')
const { mkdirSync } = require('node:fs')
;(async () => {
  mkdirSync('build/tests', { recursive: true })
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--disable-background-networking']
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1030 } })
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (m) => {
      if (m.type() === 'error') console.log('Browser:', m.text().slice(0, 140))
    })
    const base = 'http://127.0.0.1:' + (process.env.MX_WEB_PORT || 17844)
    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === base ? route.continue() : route.abort()
    )
    await page.goto(base + '/watch')
    await page.waitForTimeout(4600)
    const read = () =>
      page.evaluate(() => {
        const v = document.querySelector('video')
        return {
          seconds: v.currentTime,
          width: v.videoWidth,
          src: v.currentSrc.slice(0, 36),
          ready: v.readyState,
          error: v.error?.message,
          feed: document.querySelector('#badge').textContent,
          decoded: v.getVideoPlaybackQuality().totalVideoFrames
        }
      })
    const initial = await read()
    console.log('Player', initial)
    await page.screenshot({ path: 'build/tests/watch.png', fullPage: true })
    await page.waitForTimeout(1800)
    const second = await read()
    assert.equal(initial.width, 1280)
    assert(second.decoded > initial.decoded && second.seconds > initial.seconds)
    if (await page.locator('#switch').isVisible()) {
      await page.click('#switch')
      await page.waitForFunction(
        () =>
          document.querySelector('video').currentSrc.endsWith('replay.mp4') &&
          document.querySelector('video').currentTime > 0
      )
      await page.click('#switch')
      await page.waitForFunction(
        () =>
          /^(blob:)|live.m3u8/.test(document.querySelector('video').currentSrc) &&
          document.querySelector('video').videoWidth > 0
      )
      console.log('Live, replay, live passed')
    }
    for (const name of ['watch', 'play', 'agents']) {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(base + '/' + name)
      await page.waitForTimeout(750)
      assert(await page.locator('#' + name).isVisible())
      assert(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth))
      await page.screenshot({ path: 'build/tests/mobile-' + name + '.png', fullPage: true })
    }
    assert.deepEqual(errors, [])
    console.log('Mobile layouts passed')
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
