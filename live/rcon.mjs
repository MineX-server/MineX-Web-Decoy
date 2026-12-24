// A small client for Minecraft's remote console, on loopback only.
import net from 'node:net'

export class Rcon {
  constructor(port, password) {
    Object.assign(this, { port, password, id: 1, calls: new Map(), socket: null })
  }
  connect() {
    if (this.ready) return this.ready
    this.ready = new Promise((done, fail) => {
      const s = net.connect(this.port, '127.0.0.1')
      let data = Buffer.alloc(0)
      s.setNoDelay(true)
      s.once('connect', () => this.raw(3, this.password).then(done, fail))
      s.on('data', (part) => {
        data = Buffer.concat([data, part])
        while (data.length >= 4 && data.length >= 4 + data.readInt32LE(0)) {
          const size = data.readInt32LE(0), id = data.readInt32LE(4), text = data.toString('utf8', 12, 2 + size)
          data = data.subarray(4 + size)
          if (id === -1) return s.destroy(new Error('rcon refused the password'))
          this.calls.get(id)?.done(text)
          this.calls.delete(id)
        }
      })
      const end = (e) => {
        this.ready = this.socket = null
        for (const c of this.calls.values()) c.fail(e instanceof Error ? e : new Error('rcon closed'))
        this.calls.clear()
        fail(e instanceof Error ? e : new Error('rcon closed'))
      }
      s.once('error', end)
      s.once('close', end)
      this.socket = s
    })
    return this.ready
  }
  raw(type, text) {
    const id = this.id++, body = Buffer.from(text), packet = Buffer.alloc(14 + body.length)
    packet.writeInt32LE(10 + body.length, 0)
    packet.writeInt32LE(id, 4)
    packet.writeInt32LE(type, 8)
    body.copy(packet, 12)
    return new Promise((done, fail) => {
      const t = setTimeout(() => this.calls.delete(id) && fail(new Error('rcon timeout')), 8000)
      this.calls.set(id, { done: (v) => (clearTimeout(t), done(v)), fail: (e) => (clearTimeout(t), fail(e)) })
      this.socket.write(packet)
    })
  }
  /** Run one command and return its answer. Calls go one by one, as the server expects. */
  run(command) {
    const next = (this.last || Promise.resolve()).catch(() => {}).then(async () => (await this.connect(), this.raw(2, command)))
    this.last = next
    return next
  }
  close() {
    this.socket?.destroy()
  }
}
