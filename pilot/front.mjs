// The fake shop with the kit in front, as an owner would install it. node front.mjs KIT_FOLDER SHOP_PORT
import { createServer, request } from 'node:http'
import { join } from 'node:path'
const { createDecoy, load } = await import(join(process.argv[2], 'decoy.mjs'))
const decoy = createDecoy(load(process.argv[2]))
const shop = (req, res) => req.pipe(request({ port: process.argv[3], host: '127.0.0.1', method: req.method, path: req.url, headers: req.headers }, (r) => {
  const robots = req.url === '/robots.txt' && process.env.ROBOTS === '1' && `Disallow: ${decoy.config.console}\n`
  if (robots) delete r.headers['content-length']
  res.writeHead(r.statusCode, r.headers)
  robots ? r.on('data', (x) => res.write(x)).on('end', () => res.end(robots)) : r.pipe(res)
}))
const refuse = (req, res) => process.env.EDGE === '1' && /\/\.env/.test(req.url) && !res.writeHead(403, { server: 'cloudflare', 'content-type': 'text/html' }).end('<h1>Sorry, you have been blocked</h1>').x
const server = createServer((req, res) => refuse(req, res) || decoy.node(req, res, () => shop(req, res)))
server.listen(0, '127.0.0.1', () => console.log(server.address().port))
process.stdin.on('end', () => process.exit()).resume()
