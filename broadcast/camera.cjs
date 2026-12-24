'use strict'
const { execFileSync, spawn } = require('node:child_process')
const { once } = require('node:events')
const { mkdirSync, writeFileSync, renameSync } = require('node:fs')
const { setTimeout: delay } = require('node:timers/promises')
const { ready } = require('./feed.cjs')
const { openClient } = require('../client/session.cjs')

let mode = process.argv[2] || 'auto'
if (!/^(auto|[4-9]|10)$/.test(mode)) throw Error('Choose auto or a camera from 4 to 10.')
const record = process.argv[3] === '--record'
const stream = 'build/stream'
const id = Date.now().toString(36)
const positions = {
  4: 'Wide',
  5: 'Bridge',
  6: 'Midfield',
  7: 'Blue goal',
  8: 'Red goal',
  9: 'Blue POV',
  10: 'Red POV'
}

function publish(data) {
  writeFileSync(stream + '/state.tmp', JSON.stringify({ ...data, updated: Date.now(), id }))
  renameSync(stream + '/state.tmp', stream + '/state.json')
}

function encode() {
  const windows = execFileSync('xwininfo', ['-root', '-tree'], { encoding: 'utf8' })
  const match = windows.match(/(0x[a-fA-F\d]+) "Horizon".*1280x720\+0\+0/)
  if (!match) throw Error('Missing private 1280x720 Horizon window')
  const args = [
    '-nostdin',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'x11grab',
    '-draw_mouse',
    '0',
    '-window_id',
    match[1],
    '-framerate',
    '24',
    '-video_size',
    '1280x720',
    '-i',
    process.env.DISPLAY,
    '-an',
    '-map',
    '0:v:0',
    '-c:v',
    'libx264',
    '-profile:v',
    'main',
    '-level',
    '3.1',
    '-pix_fmt',
    'yuv420p',
    '-preset',
    'veryfast',
    '-threads',
    '3',
    '-crf',
    '19',
    '-g',
    '24',
    '-keyint_min',
    '24',
    '-sc_threshold',
    '0',
    '-flags',
    '+global_header',
    '-f',
    'tee'
  ]
  const outputs = [
    '[f=hls:hls_time=1:hls_list_size=8:hls_delete_threshold=5:hls_flags=delete_segments+independent_segments+temp_file:hls_segment_type=fmp4:hls_fmp4_init_filename=' +
      id +
      '-init.mp4:hls_segment_filename=' +
      stream +
      '/' +
      id +
      '-%06d.m4s]' +
      stream +
      '/live.m3u8'
  ]
  if (record) {
    mkdirSync('build/recordings', { recursive: true })
    outputs.push('[f=mp4:movflags=+frag_keyframe+empty_moov]build/recordings/' + id + '.mp4')
  }
  return spawn('ffmpeg', [...args, outputs.join('|')], { stdio: ['ignore', 'ignore', 'inherit'] })
}

async function run() {
  const game = openClient('PilotMX', false, true, true)
  let child,
    closing = false,
    fault
  const stop = () => {
    closing = true
  }
  const controls = require('node:readline').createInterface({ input: process.stdin })
  controls.on('line', (line) => {
    if (line.trim() === 'quit') stop()
    else if (/^(auto|[4-9]|10)$/.test(line.trim())) mode = line.trim()
    else console.log('Use a camera number (4 to 10), auto or quit.')
  })
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    publish({ live: false })
    await game.ready()
    await delay(1500)
    await game.command('chat /trigger mx set 5')
    await delay(850)
    await game.command('key f1 tap')
    await delay(400)
    child = encode()
    const exit = (e) => {
      if (!closing) {
        fault = Error('Encoder stopped: ' + e)
        stop()
      }
    }
    child.once('error', exit)
    child.once('exit', exit)
    game.done.then(() => {
      if (!closing) {
        fault = Error('Spectator exited')
        stop()
      }
    })
    console.log('Camera started', id)
    let selected,
      lastScore = [0, 0],
      target = null,
      activeSince = 0
    while (!closing) {
      const state = await game.command('state')
      if (state.screen !== 'playing') throw Error('Spectator disconnected')
      const line = (await game.command('messages 1')).actionbar || ''
      const score = line.match(/^Blue\s+(\d+)\s+(\d{1,2}:\d{2}|FINAL)\s+(\d+)\s+Red\b/)
      const rule = line.match(/First to (\d+)$/)
      if (rule) target = Number(rule[1])
      const stage = score
        ? score[2] === 'FINAL'
          ? 'Final'
          : 'In play'
        : line.includes('/trigger')
        ? 'Lobby'
        : line.includes('Paused')
        ? 'Paused'
        : 'Ready'
      if (score) lastScore = [Number(score[1]), Number(score[3])]
      if (stage === 'Lobby') lastScore = [0, 0]
      if (stage !== 'In play') activeSince = 0
      else if (!activeSince) activeSince = Date.now()
      const elapsed = activeSince ? (Date.now() - activeSince) / 1000 : 0
      const next =
        mode === 'auto'
          ? !activeSince
            ? 4
            : elapsed < 3
            ? 5
            : elapsed < 10
            ? 6
            : elapsed < 15
            ? 5
            : [4, 5, 6, 5][Math.floor((elapsed - 15) / 5) % 4]
          : Number(mode)
      if (selected !== next) {
        const reply = await game.command('chat /trigger mx set ' + next)
        if (!reply.ok) throw Error('Camera selection failed')
        selected = next
      }
      // Only game counters and fixed labels leave the camera process. Never publish chat.
      publish({
        live: ready(stream, id),
        stage,
        score: lastScore,
        target,
        clock: score?.[2] || '',
        camera: positions[selected]
      })
      await delay(500)
    }
    if (fault) throw fault
  } finally {
    closing = true
    controls.close()
    process.stdin.pause()
    publish({ live: false })
    if (child && child.exitCode === null) {
      child.kill('SIGINT')
      await Promise.race([once(child, 'exit'), delay(2200)])
    }
    await game.close()
  }
}
run().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
