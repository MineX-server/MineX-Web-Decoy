// Local Horizon launcher for Linux. Agent input never enters the process arguments.
'use strict'
const fs = require('node:fs')
const net = require('node:net')
const { join, resolve } = require('node:path')
const { spawn } = require('node:child_process')
const { setTimeout: sleep } = require('node:timers/promises')
const server = '127.0.0.1:' + Number(process.env.MX_PORT || 25983)

function openClient(name, capture = false, windowed = false, broadcast = false, more = {}) {
  if (!process.env.HORIZON_SRC) throw Error('Set HORIZON_SRC to your Java 26.3 checkout.')
  const root = resolve(process.env.HORIZON_SRC)
  const resources = join(root, '.local/horizon-client/26.3')
  const bin = ['fast', 'release']
    .map((p) => join(root, 'target', p, 'horizon-client'))
    .find((f) => fs.existsSync(f))
  if (!bin || !fs.existsSync(join(resources, 'assets')))
    throw Error('Missing the native client or 26.3 resources.')
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) throw Error('Invalid test profile.')
  if (windowed && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY)
    throw Error('A graphical session is required. Use the capture command on a headless host.')
  const base = fs.mkdtempSync('/tmp/mx-horizon-')
  const sock = join(base, 'client.sock')
  const game = join(base, 'game')
  const env = {
    ...process.env,
    HOME: base,
    HORIZON_HOME: join(base, 'client'),
    HORIZON_LAUNCHER_HOME: join(base, 'launcher'),
    HORIZON_LAUNCHER_NO_SELF_UPDATE: '1',
    HORIZON_NO_AUDIO: '1',
    XDG_RUNTIME_DIR: join(base, 'runtime'),
    XDG_CONFIG_HOME: join(base, 'config'),
    XDG_DATA_HOME: join(base, 'data'),
    XDG_CACHE_HOME: join(base, 'cache'),
    LP_NUM_THREADS: String(more.threads || 5)
  }
  if (windowed) {
    if (process.env.XDG_RUNTIME_DIR) env.XDG_RUNTIME_DIR = process.env.XDG_RUNTIME_DIR
    if (!process.env.HORIZON_NO_AUDIO) delete env.HORIZON_NO_AUDIO
  } else delete env.WAYLAND_DISPLAY
  for (const dir of [
    game,
    env.HORIZON_HOME,
    env.HORIZON_LAUNCHER_HOME,
    join(base, 'runtime'),
    env.XDG_CONFIG_HOME,
    env.XDG_DATA_HOME,
    env.XDG_CACHE_HOME
  ])
    fs.mkdirSync(dir, { mode: 0o700 })
  fs.writeFileSync(join(game, 'options.txt'), 'tutorialStep:none\nlang:en_us\nchatScale:0.75\n' + (more.options || ''))
  const [w, h] = more.size || (broadcast
    ? ['1280', '720']
    : windowed
    ? ['1440', '810']
    : capture
    ? ['1920', '1080']
    : ['960', '540'])
  const args = [
    '--game-dir',
    game,
    '--resources',
    resources,
    '--server',
    more.server || server,
    '--name',
    name,
    '--width',
    w,
    '--height',
    h,
    '--render-distance',
    '6',
    '--control-socket',
    sock
  ]
  const opts = { cwd: game, env, detached: true, stdio: ['ignore', 'ignore', 'inherit'] }
  const processHandle = windowed
    ? spawn(bin, args, opts)
    : spawn(
        'xvfb-run',
        ['-a', '-s', '-screen 0 1920x1080x24 -nolisten tcp', bin, '--offscreen', ...args],
        opts
      )
  let ended = false
  const done = new Promise((done) => {
    const close = () => {
      ended = true
      done()
    }
    processHandle.once('error', close)
    processHandle.once('exit', close)
  })
  function command(line, timeout = 12000) {
    if (/[\r\n]/.test(line)) throw Error('Expected a single command.')
    return new Promise((resolve, reject) => {
      const stream = net.createConnection(sock)
      let data = ''
      const fail = () => {
        stream.destroy()
        reject(Error('Horizon did not respond.'))
      }
      stream.setEncoding('utf8')
      stream.setTimeout(timeout, fail)
      stream.on('error', fail)
      stream.on('end', fail)
      stream.once('connect', () => stream.write(line + '\n'))
      stream.on('data', (chunk) => {
        data += chunk
        if (data.length > 1048576) return fail()
        if (!data.includes('\n')) return
        stream.destroy()
        try {
          resolve(JSON.parse(data.split('\n', 1)[0]))
        } catch {
          fail()
        }
      })
    })
  }
  async function ready() {
    const start = Date.now()
    while (!ended && Date.now() - start < 55000) {
      if (fs.existsSync(sock)) {
        const state = await command('state').catch(() => null)
        if (state?.player && state.screen === 'playing') return
      }
      await sleep(350)
    }
    throw Error('No session at ' + server + '. Check the private server and xvfb-run.')
  }
  async function screenshot() {
    const file = join(base, 'frame.png')
    fs.rmSync(file, { force: true })
    const result = await command('screenshot ' + file)
    if (!result.ok) throw Error('Screenshot unavailable.')
    return fs.readFileSync(file)
  }
  let closing
  async function shutdown() {
    if (!ended && fs.existsSync(sock)) await command('quit', 1500).catch(() => {})
    await Promise.race([done, sleep(2000, undefined, { ref: false })])
    if (!ended && processHandle.pid) {
      try {
        process.kill(-processHandle.pid, 'SIGTERM')
      } catch {}
      await Promise.race([done, sleep(1000, undefined, { ref: false })])
    }
    fs.rmSync(base, { recursive: true, force: true })
  }
  return {
    command,
    ready,
    screenshot,
    done,
    close() {
      return (closing ||= shutdown())
    }
  }
}
module.exports = { openClient }
