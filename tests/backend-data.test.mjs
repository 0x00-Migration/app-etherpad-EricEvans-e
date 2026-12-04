import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import * as backend from '../backend/server.js'

const {extractRuntime, initializeAppData, resolveRuntimeRoot} = backend

let dataRoot
let runtimeRoot

before(async () => {
  dataRoot = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'etherpad-backend-test-'))
  runtimeRoot = await extractRuntime(resolveRuntimeRoot(), dataRoot)
})

after(async () => {
  if (!dataRoot) return
  assert.equal(path.dirname(await fs.realpath(dataRoot)), await fs.realpath(os.tmpdir()))
  await fs.rm(dataRoot, {recursive: true, maxRetries: 3})
})

test('initializes Etherpad writable state entirely inside ACDE_APP_DATA', async () => {
  const dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dopame-etherpad-data-'))
  try {
    const paths = await initializeAppData(dataRoot, 9001, runtimeRoot)
    assert.equal(paths.dataRoot, path.resolve(dataRoot))
    assert.equal(paths.database, path.join(dataRoot, 'var', 'rusty.db'))
    assert.equal(paths.settings, path.join(dataRoot, 'settings.json'))
    assert.equal(paths.credentials, path.join(dataRoot, 'credentials.json'))
    assert.equal(paths.apiKey, path.join(dataRoot, 'APIKEY.txt'))
    assert.equal(paths.sessionKey, path.join(dataRoot, 'SESSIONKEY.txt'))
    assert.equal(paths.pluginPackages, path.join(dataRoot, 'plugin_packages'))
    assert.equal(paths.nodeModules, path.join(dataRoot, 'node_modules'))

    const settings = JSON.parse(await fs.readFile(paths.settings, 'utf8'))
    assert.equal(settings.title, 'Etherpad for Dopame')
    assert.equal(settings.skinName, 'colibris')
    assert.equal(settings.ip, '127.0.0.1')
    assert.equal(settings.port, 9001)
    assert.equal(settings.dbType, 'rustydb')
    assert.equal(settings.dbSettings.filename, paths.database)
    assert.equal(settings.updates.tier, 'off')
    assert.deepEqual(settings.privacy, {updateCheck: false, pluginCatalog: false})

    const installedPlugins = JSON.parse(await fs.readFile(paths.installedPlugins, 'utf8'))
    assert.deepEqual(installedPlugins, {plugins: []})
    for (const directory of [paths.dataRoot, paths.data, paths.var, paths.jsCache, paths.pluginPackages, paths.nodeModules]) {
      assert.equal((await fs.stat(directory)).isDirectory(), true)
    }
  } finally {
    await fs.rm(dataRoot, {recursive: true, force: true})
  }
})

test('uses the app private directory when Dopame provides an ephemeral backend directory', async (t) => {
  if (process.platform !== 'linux' || (await fs.statfs('/dev/shm')).type !== 0x01021994) {
    return t.skip('requires a Linux tmpfs')
  }
  const temporaryData = await fs.mkdtemp('/dev/shm/etherpad-test-')
  t.after(() => fs.rm(temporaryData, {recursive: true}))
  const dataHome = await fs.mkdtemp(path.join(os.tmpdir(), 'etherpad-private-test-'))
  t.after(() => fs.rm(dataHome, {recursive: true}))
  if ((await fs.statfs(dataHome)).type === 0x01021994) return t.skip('requires a persistent app private directory')

  const persistentData = path.join(dataHome, 'acde', 'apps', 'etherpad')
  const appPrivate = path.join(dataHome, 'acde', 'files', 'etherpad')
  const resolveData = (directory) => backend.resolveDopameDataRoot(directory, 'etherpad', dataHome)
  await fs.mkdir(persistentData, {recursive: true})
  assert.equal(await resolveData(temporaryData), temporaryData)
  await fs.mkdir(appPrivate, {recursive: true})
  assert.equal(await resolveData(persistentData), persistentData)

  const fallback = path.join(appPrivate, 'backend')
  assert.deepEqual(await Promise.all([resolveData(temporaryData), resolveData(temporaryData)]), [fallback, fallback])
  assert.equal(await resolveData(persistentData), fallback)
})

test('keeps existing user settings and installed plugin state across backend restarts', async () => {
  const dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dopame-etherpad-data-'))
  try {
    await fs.writeFile(path.join(dataRoot, 'settings.json'), JSON.stringify({title: 'Personal title'}))
    await fs.mkdir(path.join(dataRoot, 'var'), {recursive: true})
    await fs.writeFile(path.join(dataRoot, 'var', 'installed_plugins.json'), JSON.stringify({plugins: [{name: 'ep_example', version: '1.2.3'}]}))
    const paths = await initializeAppData(dataRoot, 9001, runtimeRoot)
    const existingSettings = JSON.parse(await fs.readFile(paths.settings, 'utf8'))
    assert.equal(existingSettings.title, 'Personal title')
    assert.equal(existingSettings.privacy.updateCheck, false)
    assert.equal(existingSettings.dbSettings.filename, paths.database)
    assert.deepEqual(JSON.parse(await fs.readFile(paths.installedPlugins, 'utf8')), {plugins: [{name: 'ep_example', version: '1.2.3'}]})
  } finally {
    await fs.rm(dataRoot, {recursive: true, force: true})
  }
})
test('adds offline defaults to existing JSONC settings without deleting comments or custom values', async () => {
  const dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dopame-etherpad-data-'))
  try {
    const filename = path.join(dataRoot, 'settings.json')
    await fs.writeFile(filename, '{\n  // kept by the Dopame migration\n  "title": "Personal title",\n  "privacy": { "updateCheck": true }\n}\n')
    await initializeAppData(dataRoot, 9001, runtimeRoot)
    const text = await fs.readFile(filename, 'utf8')
    assert.match(text, /kept by the Dopame migration/)
    assert.match(text, /"title": "Personal title"/)
    assert.match(text, /"updateCheck": true/)
    assert.match(text, /"pluginCatalog": false/)
    assert.match(text, /"skinName": "colibris"/)
  } finally {
    await fs.rm(dataRoot, {recursive: true, force: true})
  }
})
