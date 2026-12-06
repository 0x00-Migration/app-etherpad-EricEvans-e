import {once} from 'node:events'
import {createServer} from 'node:http'
import path from 'node:path'
import {startEtherpad} from '../backend/server.js'

const dataRoot = process.env.ETHERPAD_SHARED_DATA
if (!dataRoot || !path.isAbsolute(dataRoot)) throw new Error('Set ETHERPAD_SHARED_DATA to an absolute directory for shared Pads')
const host = process.env.ETHERPAD_SHARED_HOST || '127.0.0.1'
const port = Number(process.env.ETHERPAD_SHARED_PORT || 9001)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid ETHERPAD_SHARED_PORT')

process.env.ACDE_APP_DATA = dataRoot
process.env.PORT = String(port)
process.env.DOPAME_ETHERPAD_SHARED = '1'
const {server, stop} = await startEtherpad({embedded: true})

const assets = new Set(['/', '/app.js', '/app.css', '/etherpad-icons.woff', '/etherpad-icons.woff2'])
const listener = createServer((req, res) => {
  const pathname = (req.url || '').split('?', 1)[0]
  if (pathname === '/favicon.ico') return res.writeHead(204).end()
  const api = pathname.startsWith('/dopame/api/')
  const probe = pathname === '/dopame/shared'
  const asset = assets.has(pathname) || /^\/(editor-fonts\/[^/]+|read-only\/r\.[A-Za-z0-9]+)$/.test(pathname)
  if (!api && !probe && pathname !== '/health' && !(asset && ['GET', 'HEAD'].includes(req.method))) {
    return res.writeHead(404).end()
  }
  if (api || probe || pathname === '/health') {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Vary', 'Origin')
    if (req.headers.origin === 'http://acde.local') {
      res.setHeader('Access-Control-Allow-Origin', 'http://acde.local')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Etherpad-Session, X-Etherpad-Edit-Key, X-Etherpad-Read-Only, X-Etherpad-Mapper')
    }
    if (req.method === 'OPTIONS') return res.writeHead(204).end()
  }
  if (probe && req.method === 'GET') {
    return res.writeHead(200, {'Content-Type': 'application/json'}).end(JSON.stringify({sharedPadProtocol: 1, formattedPadCreation: true}))
  }
  server.emit('request', req, res)
})
try {
  listener.listen(port, host)
  await once(listener, 'listening')
} catch (error) {
  await stop()
  throw error
}
console.info(`Etherpad shared server listening on ${host}:${port}`)
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, async () => {
  listener.close()
  listener.closeAllConnections()
  try { await stop() }
  finally { process.exit(process.exitCode || 0) }
})
