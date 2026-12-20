'use strict'
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const fs = require('node:fs')
;(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME || '/usr/bin/chromium'
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 1060 }, offline: true })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (r.url().startsWith('http')) errors.push('Network request')
    })
    await page.goto(pathToFileURL(path.resolve('build/MineX-Agent-Arena.html')).href)
    await page.waitForFunction(() => document.querySelector('video').currentTime > 0.4)
    const chapter = page.locator('[data-time="16"]')
    if (await chapter.count()) {
      await chapter.click()
      await page.waitForFunction(() => document.querySelector('video').currentTime > 16.3)
      assert.equal(await chapter.getAttribute('aria-pressed'), 'true')
    }
    fs.mkdirSync('build/tests', { recursive: true })
    await page.screenshot({ path: 'build/tests/replay.png', fullPage: true })
    for (const id of ['agents', 'play', 'watch']) {
      await page.locator('nav a[href="#' + id + '"]').click()
      await page.waitForSelector('#' + id + ':visible')
      if (id !== 'watch') assert.ok(await page.locator('video').evaluate((v) => v.paused))
    }
    await page.setViewportSize({ width: 390, height: 844 })
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth))
    assert.deepEqual(errors, [])
    console.log('Offline playback, navigation, seeking and mobile width passed.')
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
