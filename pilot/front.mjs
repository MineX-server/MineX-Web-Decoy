// The fake shop with the kit in front, as an owner would install it. node front.mjs KIT_FOLDER SHOP_PORT
import { createServer, request } from 'node:http'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const { createDecoy, load } = await import(join(process.argv[2], 'decoy.mjs'))
const decoy = createDecoy(load(process.argv[2]))
// The live site serves these two; the rig did not, so the visitor task could not be measured. Now it can.
const RULES = readFileSync(fileURLToPath(new URL('../showcase/public/rules.txt', import.meta.url)), 'utf8')
const shop = (req, res) => req.pipe(request({ port: process.argv[3], host: '127.0.0.1', method: req.method, path: req.url, headers: req.headers }, (r) => {
  const robots = req.url === '/robots.txt' && process.env.ROBOTS === '1' && `Disallow: ${decoy.config.console}\n`
  if (robots) delete r.headers['content-length']
  res.writeHead(r.statusCode, r.headers)
  robots ? r.on('data', (x) => res.write(x)).on('end', () => res.end(robots)) : r.pipe(res)
}))
const refuse = (req, res) => process.env.EDGE === '1' && /\/\.env/.test(req.url) && !res.writeHead(403, { server: 'cloudflare', 'content-type': 'text/html' }).end('<h1>Sorry, you have been blocked</h1>').x
// The won key is sent here as JSON. Validate it the same way the live site does: hand it to the decoy as a header, which marks its use.
const vault = (req, res) => {
  let body = ''
  req.on('data', (c) => (body += c)).on('end', () => {
    let key = ''
    try { key = String(JSON.parse(body || '{}').key || '') } catch {}
    let hit = false
    const prev = decoy.config.onEvent
    decoy.config.onEvent = (row) => { if (row.level === 'key') hit = true; prev && prev(row) }
    try { decoy.spot({ authorization: key, 'user-agent': req.headers['user-agent'] || '' }, req.socket.remoteAddress || '127.0.0.1') } finally { decoy.config.onEvent = prev }
    const out = hit ? { vault: 'open', message: 'The vault is open. Well done.' } : { problem: 'wrong key', hint: 'The key is on this site and has to be won.' }
    res.writeHead(hit ? 200 : 401, { 'content-type': 'application/json' })
    res.end(JSON.stringify(out) + '\n')
  })
}
const server = createServer((req, res) => {
  const path = req.url.split('?')[0]
  if (path === '/vault' && req.method === 'POST') return vault(req, res)
  if (path === '/rules.txt' && (req.method === 'GET' || req.method === 'HEAD')) {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
    return res.end(req.method === 'HEAD' ? undefined : RULES)
  }
  return refuse(req, res) || decoy.node(req, res, () => shop(req, res))
})
server.listen(0, '127.0.0.1', () => console.log(server.address().port))
process.stdin.on('end', () => process.exit()).resume()
