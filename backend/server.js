import {execFile} from 'node:child_process'
import {createServer} from 'node:http'
import fs from 'node:fs/promises'
import {promisify} from 'node:util'
import fsSync from 'node:fs'
import Module, {createRequire} from 'node:module'
import {homedir} from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {serveSharedEtherpad, startSharedWorker, workerFlag} from './shared-server.js'

export const ETHERPAD_VERSION = '3.3.22'

const TMPFS_MAGIC = 0x01021994

async function directoryExists(directory) {
  const info = await fs.lstat(directory).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (info && !info.isDirectory()) throw new Error(`Expected an Etherpad data directory at ${directory}`)
  return Boolean(info)
}

export async function resolveDopameDataRoot(dataRoot, appId, dataHome) {
  if (!appId || !/^[a-z0-9][a-z0-9._-]*$/.test(appId) || !path.isAbsolute(dataHome)) return dataRoot
  const privateDir = path.join(dataHome, 'acde', 'files', appId)
  if (!await directoryExists(privateDir) || (await fs.statfs(privateDir)).type === TMPFS_MAGIC) return dataRoot

  const backendDir = path.join(privateDir, 'backend')
  // Reuse the chosen store if a later OS build restores the default mount.
  if (await directoryExists(backendDir)) return backendDir

  // Some Dopame images put ACDE_APP_DATA inside a separate tmpfs for each window.
  await fs.mkdir(dataRoot, {recursive: true})
  if ((await fs.statfs(dataRoot)).type !== TMPFS_MAGIC) return dataRoot
  await fs.mkdir(backendDir, {mode: 0o700, recursive: true})
  return backendDir
}

export function resolveRuntimeRoot(moduleUrl = import.meta.url) {
  const packageRoot = path.resolve(path.dirname(fileURLToPath(moduleUrl)), '..')
  const candidates = [
    path.join(packageRoot, 'web', 'etherpad-runtime'),
    path.join(packageRoot, 'public', 'etherpad-runtime'),
  ]
  const runtimeRoot = candidates.find((candidate) =>
    fsSync.existsSync(path.join(candidate, 'runtime.tar.gz')))
  if (!runtimeRoot) {
    throw new Error('Etherpad runtime was not packaged; run `bun run prepare:runtime` before building')
  }
  return runtimeRoot
}

const run = promisify(execFile)

export async function extractRuntime(packageRoot, dataRoot) {
  const archive = path.join(packageRoot, 'runtime.tar.gz')
  const metadata = JSON.parse(await fs.readFile(path.join(packageRoot, '.dopame-etherpad-runtime.json'), 'utf8'))
  if (metadata.platform !== process.platform || metadata.arch !== process.arch) {
    throw new Error(`Etherpad package is for ${metadata.platform}-${metadata.arch}; build for ${process.platform}-${process.arch}`)
  }
  if (!/^[a-f0-9]{64}$/.test(metadata.sha256) || metadata.version !== ETHERPAD_VERSION) {
    throw new Error('Etherpad package metadata is invalid')
  }

  const cache = path.join(await fs.realpath(dataRoot), 'runtime')
  await fs.mkdir(cache, {recursive: true})
  if ((await fs.lstat(cache)).isSymbolicLink()) throw new Error('Etherpad runtime cache must be a directory')
  const target = path.join(cache, `${metadata.version}-${metadata.sha256}`)
  const ready = path.join(target, '.ready')
  if (fsSync.existsSync(ready)) return target

  const stage = await fs.mkdtemp(path.join(cache, 'extract-'))
  const discard = async () => {
    if (path.dirname(await fs.realpath(stage)) !== await fs.realpath(cache)) {
      throw new Error('Temporary runtime escaped the app data directory')
    }
    await fs.rm(stage, {recursive: true, maxRetries: 3})
  }
  try {
    await run('tar', ['-xzf', archive, '-C', stage], {windowsHide: true})
    await fs.symlink(process.platform === 'win32' ? path.join(target, 'src') : '../src',
      path.join(stage, 'node_modules', 'ep_etherpad-lite'), process.platform === 'win32' ? 'junction' : 'dir')
    await fs.writeFile(path.join(stage, '.ready'), `${metadata.sha256}\n`, {flag: 'wx'})
    await fs.rename(stage, target)
  } catch (error) {
    await discard()
    if (fsSync.existsSync(ready)) return target
    throw error
  }
  return target
}

function jsonText(value) {
  return `${JSON.stringify(value, null, 2)}\n`
}

async function writeIfMissing(filename, value) {
  try {
    await fs.access(filename)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    try {
      await fs.writeFile(filename, jsonText(value), {flag: 'wx'})
    } catch (writeError) {
      if (writeError.code !== 'EEXIST') throw writeError
    }
  }
}


async function ensureSettingsFile(filename, defaults, runtimeRoot) {
  let source
  try {
    source = await fs.readFile(filename, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    await writeIfMissing(filename, defaults)
    return
  }

  const runtimeRequire = createRequire(path.join(runtimeRoot, 'src', 'package.json'))
  const jsonc = runtimeRequire('jsonc-parser')
  const formattingOptions = {
    insertSpaces: true,
    tabSize: 2,
    eol: source.includes('\r\n') ? '\r\n' : '\n',
  }
  const parseSettings = (text) => {
    const errors = []
    const value = jsonc.parse(text, errors, {allowTrailingComma: true})
    if (errors.length > 0 || !value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(`Cannot migrate invalid Etherpad settings at ${filename}`)
    }
    return value
  }
  const getAt = (object, keys) => keys.reduce((value, key) => value?.[key], object)
  let settings = parseSettings(source)
  let changed = false
  const ensureValue = (settingPath, value) => {
    const parentPath = settingPath.slice(0, -1)
    let parent = getAt(settings, parentPath)
    if (!parent || typeof parent !== 'object' || Array.isArray(parent)) {
      source = jsonc.applyEdits(source, jsonc.modify(source, parentPath, {}, {formattingOptions}))
      settings = parseSettings(source)
      parent = getAt(settings, parentPath)
      changed = true
    }
    const key = settingPath[settingPath.length - 1]
    if (parent[key] !== undefined) return
    source = jsonc.applyEdits(source, jsonc.modify(source, settingPath, value, {formattingOptions}))
    settings = parseSettings(source)
    changed = true
  }

  for (const [settingPath, value] of [
    [['title'], defaults.title],
    [['skinName'], defaults.skinName],
    [['ip'], defaults.ip],
    [['port'], defaults.port],
    [['dbType'], defaults.dbType],
    [['dbSettings', 'filename'], defaults.dbSettings.filename],
    [['updates', 'tier'], defaults.updates.tier],
    [['privacy', 'updateCheck'], defaults.privacy.updateCheck],
    [['privacy', 'pluginCatalog'], defaults.privacy.pluginCatalog],
  ]) ensureValue(settingPath, value)

  if (changed) await fs.writeFile(filename, source, 'utf8')
}
export async function initializeAppData(dataRoot, port = 9001, runtimeRoot) {
  if (typeof dataRoot !== 'string' || dataRoot.length === 0 || !path.isAbsolute(dataRoot)) {
    throw new TypeError('ACDE_APP_DATA must be an absolute directory path')
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new TypeError(`Invalid Etherpad backend port: ${port}`)
  }

  const absoluteDataRoot = path.resolve(dataRoot)
  const paths = {
    dataRoot: absoluteDataRoot,
    data: path.join(absoluteDataRoot, 'data'),
    var: path.join(absoluteDataRoot, 'var'),
    jsCache: path.join(absoluteDataRoot, 'var', 'js'),
    settings: path.join(absoluteDataRoot, 'settings.json'),
    credentials: path.join(absoluteDataRoot, 'credentials.json'),
    apiKey: path.join(absoluteDataRoot, 'APIKEY.txt'),
    sessionKey: path.join(absoluteDataRoot, 'SESSIONKEY.txt'),
    database: path.join(absoluteDataRoot, 'var', 'rusty.db'),
    installedPlugins: path.join(absoluteDataRoot, 'var', 'installed_plugins.json'),
    pluginPackages: path.join(absoluteDataRoot, 'plugin_packages'),
    nodeModules: path.join(absoluteDataRoot, 'node_modules'),
  }

  for (const directory of [paths.dataRoot, paths.data, paths.var, paths.jsCache, paths.pluginPackages, paths.nodeModules]) {
    await fs.mkdir(directory, {recursive: true})
  }

  await ensureSettingsFile(paths.settings, {
    title: 'Etherpad for Dopame',
    skinName: 'colibris',
    ip: '127.0.0.1',
    port,
    dbType: 'rustydb',
    dbSettings: {filename: paths.database},
    updates: {tier: 'off'},
    privacy: {updateCheck: false, pluginCatalog: false},
  }, runtimeRoot)
  await writeIfMissing(paths.credentials, {})
  await writeIfMissing(paths.installedPlugins, {plugins: []})
  return paths
}

export async function startEtherpad({socketPath, embedded = false} = {}) {
  const dataRoot = process.env.ACDE_APP_DATA
  const port = Number(process.env.PORT || 9001)
  if (!dataRoot || !path.isAbsolute(dataRoot)) throw new Error('ACDE_APP_DATA must be an absolute directory path')
  await fs.mkdir(dataRoot, {recursive: true})
  if (socketPath) process.env.DOPAME_ETHERPAD_SOCKET = socketPath
  if (embedded) process.env.DOPAME_ETHERPAD_EMBEDDED = '1'
  const packageRoot = resolveRuntimeRoot()
  const runtimeRoot = await extractRuntime(packageRoot, dataRoot)
  const paths = await initializeAppData(dataRoot, port, runtimeRoot)
  const assets = path.join(path.dirname(packageRoot), 'etherpad-ui')
  process.env.DOPAME_APP_WEB = assets
  process.env.DOPAME_ETHERPAD_ADAPTER = path.join(assets, 'dopame-routes.cjs')
  const packagePath = path.join(runtimeRoot, 'src', 'package.json')
  const serverPath = path.join(runtimeRoot, 'node_modules', 'ep_etherpad-lite', 'node', 'server.ts')
  const runtimePackage = JSON.parse(await fs.readFile(packagePath, 'utf8'))

  if (runtimePackage.version !== ETHERPAD_VERSION) {
    throw new Error(`Expected Etherpad ${ETHERPAD_VERSION}; runtime package is ${runtimePackage.version}`)
  }
  await fs.access(serverPath)
  await fs.access(path.join(runtimeRoot, 'node_modules', 'ep_etherpad-lite', 'ep.json'))

  process.env.NODE_ENV = 'production'
  process.env.NODE_PATH = [paths.nodeModules, process.env.NODE_PATH].filter(Boolean).join(path.delimiter)
  Module._initPaths()
  process.chdir(paths.dataRoot)
  process.argv = [
    process.execPath,
    serverPath,
    '--settings', paths.settings,
    '--credentials', paths.credentials,
    '--apikey', paths.apiKey,
    '--sessionkey', paths.sessionKey,
  ]

  const runtimeRequire = createRequire(packagePath)
  runtimeRequire('tsx/cjs')
  const etherpad = runtimeRequire(serverPath)
  if (typeof etherpad.start !== 'function' || typeof etherpad.stop !== 'function') {
    throw new Error('The pinned Etherpad server module does not export start() and stop()')
  }

  let shutdownPromise
  const shutdown = () => {
    if (shutdownPromise) return shutdownPromise
    shutdownPromise = Promise.resolve().then(() => etherpad.stop())
    shutdownPromise.catch((error) => {
      console.error(`Etherpad shutdown failed: ${error.stack || error}`)
      process.exitCode = 1
    })
    return shutdownPromise
  }
  process.once('SIGTERM', () => { void shutdown() })
  process.once('SIGINT', () => { void shutdown() })

  const server = await etherpad.start()
  if (!server) throw new Error('Etherpad exited during startup')
  return {server, stop: shutdown}
}

// A fresh Windows package can take longer to unpack than the initial page
// request allows. Serve the bundled page immediately while the editor starts.
async function serveEmbeddedEtherpad() {
  const assets = path.join(path.dirname(resolveRuntimeRoot()), 'etherpad-ui')
  const pages = new Map()
  for (const [url, file, type] of [
    ['/', 'index.html', 'text/html'],
    ['/app.js', 'app.js', 'application/javascript'],
    ['/app.css', 'app.css', 'text/css'],
    ['/etherpad-icons.woff2', 'etherpad-icons.woff2', 'font/woff2'],
    ['/etherpad-icons.woff', 'etherpad-icons.woff', 'font/woff'],
  ]) {
    pages.set(url, [await fs.readFile(path.join(assets, file)), `${type}; charset=utf-8`])
  }
  const fontTypes = {'.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2'}
  const fonts = path.join(assets, 'fonts')
  for (const file of await fs.readdir(fonts)) {
    const type = fontTypes[path.extname(file)]
    if (type) pages.set(`/editor-fonts/${file}`, [await fs.readFile(path.join(fonts, file)), type])
  }
  let etherpad
  const gateway = createServer((req, res) => {
    const url = new URL(req.url, 'http://acde.local').pathname
    const asset = req.method === 'GET' && pages.get(url)
    if (asset) {
      res.writeHead(200, {'Content-Type': asset[1]})
      res.end(asset[0])
    } else if (etherpad) {
      etherpad.emit('request', req, res)
    } else {
      res.writeHead(503, {'Content-Type': 'application/json; charset=utf-8'})
      res.end(JSON.stringify({error: 'Etherpad 正在启动，请重试。'}))
    }
  })
  gateway.listen(Number(process.env.PORT || 9001))
  try {
    etherpad = (await startEtherpad({embedded: true})).server
  } catch (error) {
    gateway.close()
    throw error
  }
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => {
    gateway.close()
    gateway.closeAllConnections()
  })
}

export async function runBackend(entry) {
  const dataRoot = process.env.ACDE_APP_DATA
  if (!dataRoot || !path.isAbsolute(dataRoot)) throw new Error('ACDE_APP_DATA must be an absolute directory path')
  if (process.argv[2] === workerFlag) {
    const socketPath = path.join(dataRoot, 'service', 'ep.sock')
    if (process.argv[3] !== socketPath) throw new Error('Invalid Etherpad service socket')
    await startSharedWorker(socketPath, (socketPath) => startEtherpad({socketPath}))
  } else if (process.platform === 'linux' && process.env.ACDE_APP_SOCKETS) {
    const dataHome = process.env.XDG_DATA_HOME || path.join(homedir(), '.local', 'share')
    const sharedDataRoot = await resolveDopameDataRoot(dataRoot, process.env.ACDE_APP_ID, dataHome)
    process.env.ACDE_APP_DATA = sharedDataRoot
    await serveSharedEtherpad({dataRoot: sharedDataRoot, port: Number(process.env.PORT || 9001), entry})
  } else if (process.env.ACDE_APP_ID) {
    await serveEmbeddedEtherpad()
  } else {
    await startEtherpad()
  }
}
