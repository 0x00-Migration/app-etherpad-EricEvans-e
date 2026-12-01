import {spawn} from 'node:child_process'
import {chmod, lstat, mkdir, unlink} from 'node:fs/promises'
import {createServer, request} from 'node:http'
import {connect} from 'node:net'
import path from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'

export const workerFlag = '--etherpad-shared-worker'

function isListening(socketPath) {
  return new Promise((resolve) => {
    const socket = connect(socketPath)
    const finish = (ready) => { socket.destroy(); resolve(ready) }
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
    socket.setTimeout(500, () => finish(false))
  })
}

export async function startSharedWorker(socketPath, start) {
  // flock is already held. A socket left by a killed worker can now be replaced.
  const previous = await lstat(socketPath).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (previous) {
    if (!previous.isSocket()) throw new Error(`Unexpected file at ${socketPath}`)
    await unlink(socketPath)
  }
  const worker = start(socketPath)
  const stop = async () => {
    try { await (await worker).stop() }
    finally { process.exit() }
  }
  process.stdin.once('end', stop)
  process.stdin.resume()
  await worker
}

export async function serveSharedEtherpad({dataRoot, port, entry}) {
  const directory = path.join(dataRoot, 'service')
  await mkdir(directory, {mode: 0o700, recursive: true})
  await chmod(directory, 0o700)
  const socketPath = path.join(directory, 'ep.sock')
  if (Buffer.byteLength(socketPath) > 107) throw new Error('The Etherpad app data path is too long for a Unix socket')
  const lock = path.join(directory, 'owner.lock')
  let child
  let startup
  let closing = false

  function launchWorker() {
    const {NODE_OPTIONS, ...env} = process.env
    const worker = spawn('flock', ['-n', '-E', '75', '-F', lock, process.execPath, entry, workerFlag, socketPath], {
      env, stdio: ['pipe', 'inherit', 'inherit'],
    })
    child = worker
    worker.stdin.on('error', () => {}) // Another window may acquire the lock and this contender exits.
    worker.once('error', (error) => console.error('Cannot start the Etherpad worker:', error.message))
    worker.once('close', (code) => {
      if (child === worker) child = undefined
      if (!closing && code !== 75) console.info(`Etherpad worker exited (${code ?? 'signal'})`)
    })
  }

  async function waitForWorker() {
    const deadline = Date.now() + 25_000
    while (!closing && Date.now() < deadline) {
      if (await isListening(socketPath)) return
      if (!child) launchWorker()
      await delay(150)
    }
    throw new Error('Etherpad is starting. Please try again.')
  }

  const frontend = createServer(async (incoming, response) => {
    try {
      if (!await isListening(socketPath)) {
        startup ??= waitForWorker().finally(() => { startup = undefined })
        await startup
      }
      if (response.destroyed) return
      const upstream = request({
        socketPath, path: incoming.url, method: incoming.method,
        headers: incoming.headers, agent: false,
      }, (reply) => {
        response.writeHead(reply.statusCode, reply.headers)
        reply.on('error', (error) => response.destroy(error))
        reply.pipe(response)
      })
      upstream.on('error', unavailable)
      response.once('close', () => upstream.destroy())
      incoming.pipe(upstream)
    } catch (error) {
      unavailable(error)
    }

    function unavailable(error) {
      if (response.destroyed) return
      if (response.headersSent) return response.destroy(error)
      response.writeHead(503, {'Content-Type': 'application/json; charset=utf-8'})
      response.end(JSON.stringify({error: 'Etherpad 正在连接，请重试。'}))
    }
  })
  frontend.listen(port)
  const close = () => {
    closing = true
    child?.stdin.end()
    frontend.close()
    frontend.closeAllConnections()
  }
  process.once('SIGTERM', close)
  process.once('SIGINT', close)
}
