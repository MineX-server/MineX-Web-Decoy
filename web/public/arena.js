'use strict'
const byId = (id) => document.getElementById(id)
const view = location.pathname === '/' ? 'watch' : location.pathname.slice(1)
byId(view).hidden = false
document.querySelector('nav a[href="/' + view + '"]').setAttribute('aria-current', 'page')
if (view === 'watch') room()

async function room() {
  const player = byId('feed')
  const toggle = byId('switch')
  const offline = byId('offline')
  const badge = byId('badge')
  let source,
    blob,
    token = 0,
    replay = false,
    hasReplay = false,
    current = '',
    channel = ''
  let attempts = 0
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  function reset() {
    token++
    player.pause()
    player.removeAttribute('src')
    player.load()
    if (blob) URL.revokeObjectURL(blob)
    blob = null
    source = null
  }
  async function read(url, raw = false) {
    const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(6000) })
    if (!r.ok) throw Error('Feed unavailable')
    return raw ? r.arrayBuffer() : r.text()
  }
  const once = (object, type) =>
    new Promise((resolve, reject) => {
      const cleanup = () => {
        object.removeEventListener(type, ok)
        object.removeEventListener('error', fail)
      }
      const ok = () => {
        cleanup()
        resolve()
      }
      const fail = () => {
        cleanup()
        reject(Error('Decoder stopped'))
      }
      object.addEventListener(type, ok, { once: true })
      object.addEventListener('error', fail, { once: true })
    })
  async function live(epoch, key) {
    // Only the single fixed rendition produced by broadcast/camera.cjs is accepted here.
    if (player.canPlayType('application/vnd.apple.mpegurl')) {
      const loaded = once(player, 'loadedmetadata')
      player.src = '/live/live.m3u8'
      player.play().catch(() => {})
      return loaded
    }
    const type = 'video/mp4; codecs="avc1.4D401F"'
    if (!window.MediaSource?.isTypeSupported(type)) throw Error('H.264 unavailable')
    source = new MediaSource()
    blob = URL.createObjectURL(source)
    player.src = blob
    await once(source, 'sourceopen')
    if (epoch !== token) return
    const buffer = source.addSourceBuffer(type)
    let cursor = -1
    async function append(file) {
      const bytes = await read('/live/' + file, true)
      if (epoch !== token) return
      const done = once(buffer, 'updateend')
      buffer.appendBuffer(bytes)
      await done
    }
    await append(key + '-init.mp4')
    while (epoch === token) {
      const playlist = await read('/live/live.m3u8')
      const all = playlist
        .split(/\r?\n/)
        .filter((n) => n.startsWith(key + '-') && /^[a-z0-9]+-[0-9]+\.m4s$/.test(n))
      for (const name of cursor < 0 ? all.slice(-3) : all) {
        const seq = Number(name.split('-')[1].split('.')[0])
        if (seq <= cursor) continue
        if (cursor >= 0 && seq > cursor + 1) throw Error('Missed segment')
        await append(name)
        if (epoch !== token) return
        if (cursor < 0 && buffer.buffered.length) {
          player.currentTime = buffer.buffered.start(0) + 0.03
          player.play().catch(() => {})
        }
        cursor = seq
      }
      if (epoch !== token) return
      const t = player.currentTime
      if (buffer.buffered.length && t - buffer.buffered.start(0) > 20) {
        const done = once(buffer, 'updateend')
        buffer.remove(0, t - 9)
        await done
      }
      if (player.error) throw Error('Playback error')
      await wait(600)
    }
  }
  toggle.onclick = () => {
    replay = !replay
    update()
  }
  player.addEventListener('playing', () => {
    attempts = 0
  })
  let busy = false
  async function update() {
    if (busy) return
    busy = true
    try {
      const status = JSON.parse(await read('/status'))
      hasReplay = Boolean(status.replay)
      const showLive = status.live && !replay
      const key = showLive ? status.id : hasReplay ? 'replay' : 'offline'
      const active = showLive && ['In play', 'Paused', 'Final'].includes(status.stage)
      byId('clock').textContent = showLive
        ? status.clock || status.stage
        : hasReplay
        ? 'Replay'
        : 'Offline'
      byId('blue').textContent = active ? status.score[0] : '–'
      byId('red').textContent = active ? status.score[1] : '–'
      byId('rule').textContent = showLive && status.target ? ' \u00a0 / \u00a0 First to ' + status.target : ''
      byId('camera').textContent = showLive ? status.camera : hasReplay ? 'Match highlights' : 'Horizon'
      badge.textContent = showLive
        ? status.stage === 'Lobby'
          ? 'Live · Lobby'
          : 'Live'
        : hasReplay
        ? 'Replay'
        : 'Offline'
      badge.className = showLive ? 'live' : ''
      toggle.hidden = !hasReplay || !status.live
      toggle.textContent = replay ? 'Back to live' : 'Watch replay'
      offline.hidden = key !== 'offline'
      if (current === key) return
      reset()
      current = key
      channel = key
      if (showLive) {
        const epoch = token
        live(epoch, key).catch(() => {
          if (epoch !== token || channel !== key) return
          current = ''
          if (++attempts > 3) {
            if (hasReplay) replay = true
            else {
              badge.textContent = 'Playback unavailable'
              offline.hidden = false
            }
          }
        })
      } else if (hasReplay) {
        player.src = '/replay.mp4'
        player.play().catch(() => {})
      }
    } catch {
      badge.textContent = 'Reconnecting'
    } finally {
      busy = false
    }
  }
  await update()
  setInterval(update, 1800)
}
