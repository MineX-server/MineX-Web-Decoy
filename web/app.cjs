'use strict'
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const net = require('node:net')
const { once } = require('node:events')
const { createHash } = require('node:crypto')
const { Seats, fail } = require('./seats.cjs')

const host = '127.0.0.1',
  webPort = Number(process.env.MX_WEB_PORT || 17844),
  agentPort = Number(process.env.MX_API_PORT || 17845),
  gamePort = Number(process.env.MX_PORT || 25983)
// Read once at startup. /status then shows when a running viewer is older than the checkout.
const build = createHash('sha256')
  .update(Buffer.concat(['app.cjs', 'seats.cjs'].map((f) => fs.readFileSync(path.join(__dirname, f)))))
  .digest('hex')
  .slice(0, 12)
const root = path.join(__dirname, '..')
const stream = path.join(root, 'build', 'stream')
const privateDir = path.join(root, 'build', 'private')
// One control socket per seat API, so two arenas can run from the same checkout.
const operator = path.join(privateDir, agentPort === 17845 ? 'seats.sock' : 'seats-' + agentPort + '.sock')
const routes = new Map([
  ['/', 'index.html'],
  ['/watch', 'index.html'],
  ['/play', 'index.html'],
  ['/agents', 'index.html'],
  ['/arena.css', 'arena.css'],
  ['/arena.js', 'arena.js'],
  ['/mark.svg', 'mark.svg']
])
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mp4': 'video/mp4',
  '.m4s': 'video/iso.segment',
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg'
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(value))
}
function allowed(req, port) {
  return req.headers.host === host + ':' + port || req.headers.host === 'localhost:' + port
}
function state() {
  try {
    const current = JSON.parse(fs.readFileSync(path.join(stream, 'state.json'), 'utf8'))
    if (
      current.live &&
      Date.now() - current.updated < 4000 &&
      fs.existsSync(path.join(stream, 'live.m3u8'))
    )
      return current
  } catch {}
  return { live: false, stage: 'Offline' }
}
function video(req, res) {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
  )
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (!allowed(req, webPort)) return json(res, 403, { error: 'host' })
  if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: 'read_only' })
  const url = req.url.split('?')[0]
  if (url === '/status')
    return json(res, 200, {
      ...state(),
      replay: fs.existsSync(path.join(root, 'build/replay.mp4')),
      build
    })
  let file
  if (routes.has(url)) file = path.join(__dirname, 'public', routes.get(url))
  if (url === '/poster.jpg') file = path.join(root, 'docs/media/arena.jpg')
  if (url === '/replay.mp4') file = path.join(root, 'build/replay.mp4')
  if (/^\/live\/(live\.m3u8|[a-z0-9]+-(init\.mp4|[0-9]{6,10}\.m4s))$/.test(url)) {
    const current = state()
    const name = url.slice(6)
    if (current.live && (name === 'live.m3u8' || name.startsWith(current.id + '-')))
      file = path.join(stream, name)
  }
  if (!file) return json(res, 404, { error: 'missing' })
  if (file.endsWith('index.html')) {
    const html = fs
      .readFileSync(file, 'utf8')
      .replaceAll('127.0.0.1:25983', host + ':' + gamePort)
      .replaceAll('127.0.0.1:17845', host + ':' + agentPort)
    res.writeHead(200, { 'Content-Type': mime['.html'], 'Cache-Control': 'no-store' })
    return res.end(req.method === 'HEAD' ? undefined : html)
  }
  fs.stat(file, (err, stats) => {
    if (err || !stats.isFile()) return json(res, 404, { error: 'missing' })
    const headers = { 'Content-Type': mime[path.extname(file)], 'Cache-Control': 'no-store' }
    let start = 0,
      end = stats.size - 1,
      status = 200
    if (url === '/replay.mp4') {
      headers['Accept-Ranges'] = 'bytes'
      if (req.headers.range) {
        const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range)
        if (!m || Number(m[1]) >= stats.size || (m[2] && Number(m[2]) < Number(m[1]))) {
          res.writeHead(416, { 'Content-Range': 'bytes */' + stats.size })
          return res.end()
        }
        start = Number(m[1])
        end = m[2] ? Math.min(Number(m[2]), end) : end
        headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + stats.size
        status = 206
      }
      headers['Content-Length'] = end - start + 1
    }
    res.writeHead(status, headers)
    if (req.method === 'HEAD') return res.end()
    const reader = fs.createReadStream(file, url === '/replay.mp4' ? { start, end } : {})
    res.once('close', () => reader.destroy())
    reader.on('error', () => res.destroy()).pipe(res)
  })
}
async function body(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))
    throw fail(415, 'json_required')
  let size = 0
  const parts = []
  for await (const part of req) {
    size += part.length
    if (size > 2048) throw fail(413, 'too_large')
    parts.push(part)
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'))
  } catch {
    throw fail(400, 'bad_json')
  }
}
function agentAPI(seats) {
  return async (req, res) => {
    try {
      if (!allowed(req, agentPort) || req.headers.origin !== undefined || req.headers['sec-fetch-site'])
        throw fail(403, 'clients_only')
      if (req.method !== 'POST') throw fail(405, 'post_only')
      const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization || '')?.[1]
      if (!token) throw fail(401, 'bearer_required')
      if (req.url === '/v1/claim') return json(res, 200, await seats.claim(token))
      if (req.url === '/v1/action') return json(res, 200, await seats.action(token, await body(req)))
      if (req.url === '/v1/leave') {
        if (!seats.release(token)) throw fail(401, 'invalid_session')
        return json(res, 200, { ok: true })
      }
      throw fail(404, 'missing')
    } catch (e) {
      json(res, e.status || 500, { error: e.status ? e.code : 'unavailable' })
    }
  }
}
function issue(team, file) {
  if (!['blue', 'red'].includes(team)) throw Error('Choose blue or red')
  if (file) {
    const dest = path.resolve(file)
    if (dest.startsWith(root + path.sep) && path.dirname(dest) !== privateDir) {
      throw Error('Store invitations in build/private/ or outside this checkout.')
    }
    if (fs.existsSync(dest)) throw Error('Choose a new invitation file.')
  }
  const socket = net.createConnection(operator)
  socket.once('connect', () => socket.write(team + '\n'))
  socket.setTimeout(3000, () => socket.destroy(Error('Timeout')))
  let data = ''
  socket.setEncoding('utf8')
  socket.on('data', (chunk) => {
    data += chunk
  })
  socket.on('end', () => {
    try {
      const invite = JSON.parse(data)
      if (!invite.ticket) throw Error(invite.error || 'No ticket received')
      if (file) {
        fs.writeFileSync(file, data, { mode: 0o600, flag: 'wx' })
        console.log(
          'Invitation ready for ' + invite.agent + '. Valid for ' + invite.expires_in + ' seconds.'
        )
      } else process.stdout.write(data)
    } catch (e) {
      console.error(e.code === 'EEXIST' ? 'Choose a new file.' : 'Unable to issue invitation.')
      process.exitCode = 1
    }
  })
  socket.on('error', () => {
    console.error('Start ./arena.sh web first.')
    process.exitCode = 1
  })
}
async function main() {
  process.umask(0o077)
  if (process.argv[2] === 'invite') return issue(process.argv[3], process.argv[4])
  const seats = new Seats()
  const publicWeb = http.createServer(video)
  const api = http.createServer({ requestTimeout: 5000, headersTimeout: 4000 }, agentAPI(seats))
  const owner = net.createServer((socket) => {
    socket.setTimeout(2000, () => socket.destroy())
    socket.on('error', () => socket.destroy())
    socket.once('data', (data) => {
      let reply
      try {
        reply = seats.issue(data.toString('ascii').trim())
      } catch (e) {
        reply = { error: e.code }
      }
      socket.end(JSON.stringify(reply) + '\n')
    })
  })
  function stop() {
    for (const s of [owner, api, publicWeb]) {
      s.close()
      s.closeAllConnections?.()
    }
    seats.close()
  }
  try {
    // Obtain the exclusive TCP listeners before clearing a stale local control socket.
    await once(publicWeb.listen(webPort, host), 'listening')
    await once(api.listen(agentPort, host), 'listening')
    fs.mkdirSync(privateDir, { mode: 0o700, recursive: true })
    if (fs.existsSync(operator) && fs.lstatSync(operator).isSocket()) fs.unlinkSync(operator)
    await once(owner.listen(operator), 'listening')
    for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, stop)
    console.log('Watch at http://' + host + ':' + webPort + '/watch')
  } catch (e) {
    stop()
    throw e
  }
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
module.exports = { video, agentAPI, state }
