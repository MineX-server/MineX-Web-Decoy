// Install the kit on real servers by following its own recipes word for word, then run its doctor.
// node tests/install.mjs WORK_FOLDER [express next nginx caddy apache docker]
// WORK_FOLDER/express and WORK_FOLDER/next need those packages installed. caddy, apache and docker use Docker.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname, WORK = resolve(process.argv[2])
const kinds = process.argv.slice(3).length ? process.argv.slice(3) : ['express', 'next', 'nginx', 'caddy', 'apache', 'docker']
const first = 28100 + (process.pid % 500) * 8
const sh = (cmd, args, o = {}) => {
  const r = spawnSync(cmd, args.map(String), { encoding: 'utf8', timeout: 110000, ...o })
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') + (r.error || '') }
}
const must = (r, what) => {
  if (r.code !== 0) throw new Error(`${what}\n${r.out}`)
  return r.out
}
const up = async (url) => {
  for (let i = 0; i < 150; i++) {
    try {
      return await fetch(url)
    } catch {
      await new Promise((r) => setTimeout(r, 200))
    }
  }
  throw new Error(`${url} did not start`)
}

async function install(kind, n) {
  const dir = mkdtempSync(join(WORK, kind + '-')), port = first + n * 2, side = port + 1, site = `http://127.0.0.1:${port}`
  const running = [], boxes = []
  const run = (cmd, args, o = {}) => {
    const p = spawn(cmd, args.map(String), { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'], detached: true, ...o })
    p.text = ''
    for (const s of [p.stdout, p.stderr]) s.on('data', (x) => (p.text += x))
    running.push(p)
    return p
  }
  const box = (image, args, cmd = []) => {
    const name = `breach-test-${process.pid}-${n}-${boxes.length}`
    boxes.push(name)
    must(sh('docker', ['run', '-d', '--rm', '--name', name, '--network', 'host', '--memory', '256m', ...args, image, ...cmd]), 'docker run ' + image)
  }
  const end = async () => {
    for (const p of running.splice(0)) {
      try {
        process.kill(-p.pid)
      } catch {}
      if (p.exitCode === null) await Promise.race([new Promise((r) => p.once('exit', r)), new Promise((r) => setTimeout(r, 3000))])
    }
    for (const b of boxes.splice(0)) sh('docker', ['rm', '-f', b])
  }
  const cli = (...a) => sh(process.execPath, [join(dir, 'breach/cli.mjs'), ...a])
  const recipe = (name = kind) => must(cli('recipe', name, '--port', side), 'recipe')
  const lines = (text) => text.split('\n').filter((l) => !/^\s*(#|\/\/)/.test(l)).join('\n')
  const trust = () => {
    const file = join(dir, 'breach/config.json')
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file)), trustProxy: true }))
  }
  writeFileSync(join(dir, 'index.html'), '<h1>A real home page</h1>')
  /** Start the site. The first time without the decoy, then with the lines of the recipe. */
  const start = {
    express(text) {
      if (!existsSync(join(dir, 'node_modules'))) symlinkSync(join(WORK, 'express/node_modules'), join(dir, 'node_modules'))
      const [head, use] = text ? lines(text).split('\n\n')[0].trim().split('\n') : ['', '']
      writeFileSync(join(dir, 'app.mjs'), `import express from 'express'\n${head}\nconst app = express()\n${use}\napp.use(express.json())\napp.post('/echo', (q, r) => r.json(q.body))\napp.get('/', (q, r) => r.sendFile(process.cwd() + '/index.html'))\napp.use('/files', express.static('.'))\napp.listen(${port}, '127.0.0.1')\n`)
      run(process.execPath, ['app.mjs'])
    },
    next(text) {
      if (!existsSync(join(dir, 'node_modules'))) sh('cp', ['-r', join(WORK, 'next/node_modules'), dir])
      mkdirSync(join(dir, 'app/echo'), { recursive: true })
      writeFileSync(join(dir, 'package.json'), '{"private":true}')
      writeFileSync(join(dir, 'app/layout.js'), 'export default ({ children }) => <html><body>{children}</body></html>\n')
      writeFileSync(join(dir, 'app/page.js'), 'export default () => <h1>A real home page</h1>\n')
      writeFileSync(join(dir, 'app/echo/route.js'), 'export const POST = async (q) => Response.json(await q.json())\n')
      writeFileSync(join(dir, 'next.config.mjs'), `export default {\n${text ? lines(text) : ''}\n}\n`)
      run(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', port, '-H', '127.0.0.1'], { env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } })
    },
    nginx(text) {
      writeFileSync(join(dir, 'nginx.conf'), `daemon off; pid ${dir}/pid; error_log stderr; worker_processes 1; user root;\nevents {}\nhttp { access_log off; server { listen 127.0.0.1:${port}; root ${dir};\n location ~ /\\. { deny all; }\n location = /echo { return 200 '{"a":1}'; }\n${text ? lines(text) : ''}\n} }\n`)
      must(sh('nginx', ['-t', '-c', join(dir, 'nginx.conf')]), 'nginx -t')
      run('nginx', ['-c', join(dir, 'nginx.conf')])
    },
    caddy(text) {
      writeFileSync(join(dir, 'Caddyfile'), `{\n admin off\n auto_https off\n}\nhttp://127.0.0.1:${port} {\n bind 127.0.0.1\n respond /echo \`{"a":1}\`\n root * /site\n file_server\n${text ? lines(text) : ''}\n}\n`)
      box('caddy:2-alpine', ['-v', `${dir}:/site:ro`], ['caddy', 'run', '--config', '/site/Caddyfile', '--adapter', 'caddyfile'])
    },
    apache(text) {
      const mods = ['mpm_event', 'unixd', 'authz_core', 'dir', 'mime', 'headers', 'proxy', 'proxy_http', 'alias'].map((m) => `LoadModule ${m}_module modules/mod_${m}.so`).join('\n')
      writeFileSync(join(dir, 'httpd.conf'), `ServerRoot /usr/local/apache2\nServerName test\nListen 127.0.0.1:${port}\n${mods}\nErrorLog /proc/self/fd/2\nPidFile /tmp/httpd-${port}.pid\n<VirtualHost *:${port}>\nDocumentRoot /site\nDirectoryIndex index.html\nAliasMatch ^/echo$ /site/echo.json\n<Directory /site>\nRequire all granted\n</Directory>\n<FilesMatch "^\\.">\nRequire all denied\n</FilesMatch>\n${text ? lines(text) : ''}\n</VirtualHost>\n`)
      writeFileSync(join(dir, 'echo.json'), '{"a":1}')
      box('httpd:2.4-alpine', ['-v', `${dir}:/site:ro`], ['httpd', '-D', 'FOREGROUND', '-f', '/site/httpd.conf'])
    }
  }
  try {
    const web = kind === 'docker' ? 'nginx' : kind
    start[web]()
    await up(site)
    must(sh(process.execPath, [join(ROOT, 'kit/cli.mjs'), 'init', dir, '--site', site, '--text']), 'init')
    if (cli('doctor', '--site', site).code === 0) throw new Error('doctor passed before the kit was connected')
    await end()
    if (web !== 'express') {
      trust()
      if (kind === 'docker') {
        const line = /command: node (.*)/.exec(recipe('docker'))[1].replace('0.0.0.0', '127.0.0.1').split(' ')
        box(/image: (.*)/.exec(recipe('docker'))[1], ['-v', `${dir}/breach:/breach`], ['node', ...line])
      } else run(process.execPath, [join(dir, 'breach/cli.mjs'), 'serve', '--port', side])
      await up(`http://127.0.0.1:${side}/`)
    }
    const recipeText = recipe(web)
    start[web](recipeText)
    await up(site)
    const report = cli('doctor', '--site', site)
    must(report, 'doctor')
    const home = await (await fetch(site)).text(), echo = await (await fetch(site + '/echo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"a":1}' })).json().catch(() => 'unreadable')
    if (!home.includes('A real home page') || (kind !== 'apache' && kind !== 'caddy' && echo.a !== 1)) throw new Error(`the site changed: ${JSON.stringify(echo)}`)
    const { console: door } = JSON.parse(readFileSync(join(dir, 'breach/config.json')))
    cli('off')
    const closed = (await fetch(site + door)).status
    cli('on')
    if (kind === 'express') {
      await end()
      rmSync(join(dir, 'breach/config.json'))
      start[web](recipeText)
      if ((await up(site)).status !== 200) throw new Error('the site broke without the config')
      await end()
      rmSync(join(dir, 'breach'), { recursive: true })
      const cjs = recipeText.split('// In a CommonJS file:\n')[1].split('\n\n')[0]
      writeFileSync(join(dir, 'app.cjs'), `const app = require('express')()\n${cjs}\napp.get('/', (q, r) => r.send('home'))\napp.listen(${port}, '127.0.0.1')\n`)
      run(process.execPath, ['app.cjs'])
      if ((await up(site)).status !== 200) throw new Error('the site broke without the folder')
    }
    if (closed !== 404) throw new Error(`off answered ${closed}`)
    console.log(` ok   ${kind}: ${report.out.match(/ ok /g).length} doctor checks, site unchanged, off and on work`)
  } catch (e) {
    process.exitCode = 1
    console.log(`FAIL  ${kind}: ${e.message.slice(0, 2500)}\n${running.map((p) => p.text.slice(-800)).join('\n')}`)
  } finally {
    await end()
    rmSync(dir, { recursive: true, force: true })
  }
}
await Promise.all(kinds.map(install))
