'use strict'
const fs = require('node:fs')
const path = require('node:path')

// FFmpeg replaces a shared playlist. After a restart it can still describe the previous camera.
// Check it once per producer update so new viewers never start with the previous recording.
function ready(directory, id, now = Date.now()) {
  const playlist = path.join(directory, 'live.m3u8')
  try {
    if (now - fs.statSync(playlist).mtimeMs > 6000) return false
    const rows = fs.readFileSync(playlist, 'utf8').split(/\r?\n/)
    const init = id + '-init.mp4'
    if (!rows.includes('#EXT-X-MAP:URI="' + init + '"') || rows.includes('#EXT-X-ENDLIST')) return false
    const segments = rows.filter((row) => row && !row.startsWith('#'))
    if (
      segments.length < 3 ||
      !segments.every((row) => row.startsWith(id + '-') && /^[a-z0-9]+-\d{6,10}\.m4s$/.test(row))
    )
      return false
    return [init, ...segments.slice(-3)].every(
      (name) => fs.statSync(path.join(directory, name)).size > 0
    )
  } catch {
    return false
  }
}

module.exports = { ready }
