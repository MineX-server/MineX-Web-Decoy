'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { ready } = require('../broadcast/feed.cjs')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mx-feed-'))
function write(name, body = 'media') {
  fs.writeFileSync(path.join(dir, name), body)
}
try {
  const index = '#EXTM3U\n#EXT-X-MAP:URI="new-init.mp4"\n'
  const names = [0, 1, 2].map((i) => 'new-00000' + i + '.m4s')
  const playlist = index + names.join('\n') + '\n'
  assert.equal(ready(dir, 'new'), false)
  write('new-init.mp4')
  for (const name of names) write(name)
  write('live.m3u8', playlist.replaceAll('new-', 'old-'))
  assert.equal(ready(dir, 'new'), false)
  write('live.m3u8', index + names.slice(0, 2).join('\n'))
  assert.equal(ready(dir, 'new'), false)
  write('live.m3u8', playlist)
  assert.equal(ready(dir, 'new'), true)
  assert.equal(ready(dir, 'new', Date.now() + 7000), false)
  write(names[1], '')
  assert.equal(ready(dir, 'new'), false)
  write(names[1])
  write('live.m3u8', playlist + '#EXT-X-ENDLIST\n')
  assert.equal(ready(dir, 'new'), false)
  console.log('Startup, restart, short, stalled, empty and ended playlists checked.')
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
