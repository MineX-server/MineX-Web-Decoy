'use strict'
// Mount the same topic grid as makeGuide and follow its actual link in Chromium.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
;(async () => {
  const base = 'http://127.0.0.1:17844'
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME || '/usr/bin/chromium'
  })
  try {
    const context = await browser.newContext()
    await context.route('**/*', (route) =>
      new URL(route.request().url()).origin === base ? route.continue() : route.abort()
    )
    const page = await context.newPage()
    await page.setContent(
      '<div id="gw-guide" class="gw gw-menu on"><div class="box gw-panel"><div class="grid"><button data-topic="help">Help</button></div></div></div>'
    )
    await page.addScriptTag({
      type: 'module',
      content:
        fs.readFileSync('integrations/gather.mjs', 'utf8') + '\nwindow.addArena = installArenaLink'
    })
    await page.waitForFunction(() => typeof window.addArena === 'function')
    assert.equal(
      await page.evaluate((url) => {
        const guide = document.querySelector('#gw-guide')
        guide.onclick = () => {
          guide.hidden = true
        }
        window.addArena(guide, url)
        window.addArena(guide, url)
        try {
          window.addArena(guide, url + '?unexpected=1')
        } catch {
          return true
        }
        return false
      }, base + '/watch'),
      true
    )
    assert.equal(await page.locator('[data-arena-watch]').count(), 1)
    const opened = context.waitForEvent('page')
    await page.getByRole('button', { name: /Watch Agent Arena/ }).click()
    const tab = await opened
    await tab.waitForSelector('#watch:visible')
    assert.equal(tab.url(), base + '/watch')
    assert.ok(await tab.evaluate(() => window.opener === null && document.referrer === ''))
    assert.equal(await page.locator('#gw-guide').isVisible(), true)
    console.log('Gather guide fixture opened the local viewer in an isolated tab.')
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
