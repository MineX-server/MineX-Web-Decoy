// Real pictures of a match: one invisible spectator per arena, drawn by the native Horizon client without a screen.
// It stands behind the visitor's player and always looks the way "ahead" points, so the picture agrees with the numbers.
import { createHash, createHmac } from 'node:crypto'
import { createRequire } from 'node:module'
import net from 'node:net'
// Loaded only when pictures are on. A service without pictures does not carry the client.
const openClient = (...a) => createRequire(import.meta.url)('../client/session.cjs').openClient(...a)

export const NAME = 'MxEye'
const wait = (ms) => new Promise((done) => setTimeout(done, ms))

const varint = (n) => {
  const out = []
  for (n >>>= 0; n > 127; n >>>= 7) out.push((n & 127) | 128)
  return Buffer.from([...out, n])
}
/** [value, next offset], or null when the bytes are not all here yet. */
function number(buf, at) {
  for (let i = 0, v = 0; i < 5; i++) {
    if (at + i >= buf.length) return null
    v |= (buf[at + i] & 127) << (7 * i)
    if (buf[at + i] < 128) return [v, at + i + 1]
  }
  throw new Error('bad number')
}
/** Velocity's signed login for the camera and for nobody else. The same format as agents/src/net.rs. */
function signed(secret) {
  const text = (s) => Buffer.concat([varint(s.length), Buffer.from(s)])
  const id = createHash('md5').update('OfflinePlayer:' + NAME).digest()
  id[6] = (id[6] & 15) | 48
  id[8] = (id[8] & 63) | 128
  const data = Buffer.concat([varint(1), text('127.0.0.1'), id, text(NAME), varint(0)])
  return Buffer.concat([createHmac('sha256', secret).update(data).digest(), data])
}
/** The packet that puts players in teams, in Java 26.3. Smaller numbers are used before the game starts, this one is not. */
const TEAMS = 111
/**
 * A door on loopback that adds the signature during login. After that it leaves out one thing: teams. Names over players
 * in a team are always drawn, and a visitor must never read the name of the person it plays. Without teams F1 hides them.
 * The arenas do not compress, so every packet can be read as it is.
 */
function door(port, secret) {
  const server = net.createServer((client) => {
    const game = net.connect(port, '127.0.0.1')
    let held = Buffer.alloc(0), open = false
    client.pipe(game)
    game.on('data', (part) => {
      held = held.length ? Buffer.concat([held, part]) : part
      const out = []
      try {
        for (let size; (size = number(held, 0)) && held.length >= size[0] + size[1]; ) {
          const frame = held.subarray(0, size[0] + size[1]), body = frame.subarray(size[1]), [id, a] = number(body, 0)
          held = held.subarray(frame.length)
          if (!open && id === 4) {
            // The server asks who this is.
            const [query] = number(body, a), answer = Buffer.concat([varint(2), varint(query), Buffer.from([1]), signed(secret)])
            game.write(Buffer.concat([varint(answer.length), answer]))
            continue
          }
          if (!open && id === 3) throw new Error('this arena compresses')
          if (!open && id === 2) open = true
          else if (open && id === TEAMS) continue
          out.push(frame)
        }
        if (out.length) client.write(Buffer.concat(out))
      } catch {
        client.destroy()
      }
    })
    for (const [a, b] of [[client, game], [game, client]]) a.on('error', () => b.destroy()).on('close', () => b.destroy())
  })
  return new Promise((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', () => done(server)))
}

export class Camera {
  constructor(port, secret, run) {
    this.run = run
    this.line = this.open(port, secret)
    this.line.catch(() => (this.failed = true))
  }
  async open(port, secret) {
    this.door = await door(port, secret)
    if (this.closed) return this.door.close()
    this.eye = openClient(NAME, false, false, false, { server: '127.0.0.1:' + this.door.address().port, size: ['640', '360'], threads: 2, options: 'maxFps:10\nrenderClouds:"false"\n' })
    this.eye.done.then(() => (this.failed = true))
    await this.eye.ready()
    await this.eye.command('key f1 tap')
    // The world has to arrive before the first picture is worth anything.
    await wait(2500)
  }
  get gone() {
    return Boolean(this.failed || this.closed)
  }
  /** One PNG from behind this player. Blue attacks towards +x and Red towards -x. */
  shoot(player, yaw) {
    const next = this.line.then(async () => {
      await this.run(`execute at ${player} rotated ${yaw} 0 run tp ${NAME} ^-1.5 ^2.3 ^-4.4 ${yaw} 18`)
      await wait(260)
      if ((await this.eye.command('state')).screen !== 'playing') {
        this.close()
        throw new Error('the camera lost its connection')
      }
      return this.eye.screenshot()
    })
    this.line = next.catch(() => {})
    return next
  }
  close() {
    this.closed = true
    this.door?.close()
    this.eye?.close()
  }
}
