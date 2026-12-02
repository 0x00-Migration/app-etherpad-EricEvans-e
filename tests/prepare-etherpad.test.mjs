import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {test} from 'node:test'
import {extractRuntime, resolveRuntimeRoot} from '../backend/server.js'

test('builds a relocatable Etherpad archive for this platform', async () => {
  const packageDir = resolveRuntimeRoot()
  const archive = path.join(packageDir, 'runtime.tar.gz')
  const metadata = JSON.parse(await fs.readFile(path.join(packageDir, '.dopame-etherpad-runtime.json'), 'utf8'))
  const entries = execFileSync('tar', ['-tf', archive], {encoding: 'utf8', maxBuffer: 16_000_000})
  assert.ok(entries.includes('src/node/server.ts'))
  assert.ok(entries.includes('node_modules/ueberdb2/package.json'))
  assert.ok(entries.includes('LICENSE'))
  assert.equal(metadata.platform, process.platform)
  assert.equal(metadata.arch, process.arch)
  assert.equal(metadata.sha256, createHash('sha256').update(await fs.readFile(archive)).digest('hex'))

  const data = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'etherpad-package-test-'))
  try {
    const runtime = await extractRuntime(packageDir, data)
    assert.equal(await extractRuntime(packageDir, data), runtime)
    const entry = path.join(runtime, 'src', 'node', 'server.ts')
    assert.equal(await fs.realpath(path.join(runtime, 'node_modules', 'ep_etherpad-lite', 'node', 'server.ts')), await fs.realpath(entry))
    for (const [file, source] of [
      ['index.html', 'index.html'], ['app.js', 'src/main.js'], ['app.css', 'src/main.css'],
      ['dopame-routes.cjs', 'adapter/dopame-routes.cjs'], ['changeset.cjs', 'adapter/changeset.cjs'],
      ['pad-update-signal.cjs', 'adapter/pad-update-signal.cjs'],
    ]) {
      assert.equal(await fs.readFile(path.join(path.dirname(packageDir), 'etherpad-ui', file), 'utf8'), await fs.readFile(new URL(`../${source}`, import.meta.url), 'utf8'))
    }
  } finally {
    assert.equal(path.dirname(await fs.realpath(data)), await fs.realpath(os.tmpdir()))
    await fs.rm(data, {recursive: true, maxRetries: 3})
  }
})
