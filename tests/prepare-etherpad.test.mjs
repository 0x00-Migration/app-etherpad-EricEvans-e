import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {test} from 'node:test'
import {Script} from 'node:vm'
import {pathToFileURL} from 'node:url'
import {extractRuntime, resolveRuntimeRoot} from '../backend/server.js'

test('parses Etherpad UI source as a classic browser script', async () => {
  const languageScript = (await fs.readFile(new URL('../src/ui-language.js', import.meta.url), 'utf8')).trimEnd()
  const appScript = await fs.readFile(new URL('../src/main.js', import.meta.url), 'utf8')
  assert.doesNotThrow(() => new Script(`${languageScript}\n\n${appScript}`, {filename: 'etherpad-ui/app.js'}))
})

test('finds the runtime archive from the installed backend entry', async () => {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'etherpad-package-layout-'))
  try {
    const assets = path.join(root, 'web', 'etherpad-runtime')
    await fs.mkdir(assets, {recursive: true})
    await fs.writeFile(path.join(assets, 'runtime.tar.gz'), '')
    const backend = pathToFileURL(path.join(root, 'backend', 'server.js'))
    assert.equal(resolveRuntimeRoot(backend), assets)
  } finally {
    await fs.rm(root, {recursive: true, force: true})
  }
})

test('builds a relocatable Etherpad archive for this platform', async () => {
  const packageDir = resolveRuntimeRoot()
  const archive = path.join(packageDir, 'runtime.tar.gz')
  const metadata = JSON.parse(await fs.readFile(path.join(packageDir, '.dopame-etherpad-runtime.json'), 'utf8'))
  const entries = new Set(execFileSync('tar', ['-tf', archive], {encoding: 'utf8', maxBuffer: 16_000_000})
    .split(/\r?\n/).map((entry) => entry.replace(/^\.\//, '')))
  const upstreamSources = execFileSync('git', ['ls-files', '-z', '--', 'src'], {
    cwd: new URL('../upstream/etherpad/', import.meta.url),
    encoding: 'utf8',
  }).split('\0').filter(Boolean)
  assert.ok(upstreamSources.length > 0)
  assert.deepEqual(upstreamSources.filter((file) => !entries.has(file)), [], 'Etherpad source files missing from archive')
  assert.ok(entries.has('node_modules/ueberdb2/package.json'))
  assert.ok(entries.has('LICENSE'))
  for (const file of ['NotoSansSC-Regular.otf', 'NotoSansSC-Bold.otf', 'LICENSE']) {
    assert.ok(entries.has(`src/node/utils/pdf-fonts/${file}`), `Missing bundled PDF font asset: ${file}`)
  }
  if (process.platform === 'linux' && process.arch === 'x64') {
    assert.ok(entries.has('node_modules/@esbuild/linux-x64/bin/esbuild'))
  }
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
      ['app.css', 'src/main.css'],
      ['dopame-routes.cjs', 'adapter/dopame-routes.cjs'], ['changeset.cjs', 'adapter/changeset.cjs'],
      ['pad-update-signal.cjs', 'adapter/pad-update-signal.cjs'],
      ['etherpad-icons.woff2', 'upstream/etherpad/src/static/font/fontawesome-etherpad.woff2'],
      ['etherpad-icons.woff', 'upstream/etherpad/src/static/font/fontawesome-etherpad.woff'],
      ['fonts/RobotoMono-Regular.ttf', 'upstream/etherpad/src/static/font/RobotoMono-Regular.ttf'],
      ['fonts/PlayfairDisplay.ttf', 'assets/editor-fonts/PlayfairDisplay.ttf'],
      ['fonts/OFL-PlayfairDisplay.txt', 'assets/editor-fonts/OFL-PlayfairDisplay.txt'],
    ]) {
      assert.equal(await fs.readFile(path.join(path.dirname(packageDir), 'etherpad-ui', file), 'utf8'), await fs.readFile(new URL(`../${source}`, import.meta.url), 'utf8'))
    }
    const appScript = await fs.readFile(path.join(path.dirname(packageDir), 'etherpad-ui', 'app.js'), 'utf8')
    const markdownLicense = await fs.readFile(path.join(path.dirname(packageDir), 'etherpad-ui', 'THIRD-PARTY-LICENSES', 'marked-LICENSE.md'), 'utf8')
    assert.equal(markdownLicense, await fs.readFile(new URL('../node_modules/marked/LICENSE', import.meta.url), 'utf8'))
    const languageSource = await fs.readFile(new URL('../src/ui-language.js', import.meta.url), 'utf8')
    const revisionDiffSource = await fs.readFile(new URL('../src/revision-diff.cjs', import.meta.url), 'utf8')
    const redactionSource = await fs.readFile(new URL('../src/redacted-export.cjs', import.meta.url), 'utf8')
    const appSource = await fs.readFile(new URL('../src/main.js', import.meta.url), 'utf8')
    assert.ok(appScript.startsWith([languageSource, revisionDiffSource, redactionSource].map((source) => source.trimEnd()).join('\n\n')))
    assert.match(appScript, /etherpadMarkdown/)
    assert.ok(appScript.includes(appSource.trimEnd()))
    assert.doesNotMatch(appScript, /^\s*(?:import|export)\s.+$/m)
    assert.doesNotMatch(appScript, /https?:\/\/[^\s"']+\.(?:js|mjs)/)
    const html = await fs.readFile(path.join(path.dirname(packageDir), 'etherpad-ui', 'index.html'), 'utf8')
    const css = await fs.readFile(path.join(path.dirname(packageDir), 'etherpad-ui', 'app.css'), 'utf8')
    const sourceHtml = await fs.readFile(new URL('../index.html', import.meta.url), 'utf8')
    const sourceCss = await fs.readFile(new URL('../src/main.css', import.meta.url), 'utf8')
    const upstreamRequire = createRequire(new URL('../upstream/etherpad/src/package.json', import.meta.url))
    const expectedCss = upstreamRequire('esbuild').transformSync(sourceCss, {
      loader: 'css', minify: false, legalComments: 'inline',
    }).code
    assert.ok(html.startsWith(sourceHtml.slice(0, sourceHtml.indexOf('<link rel="stylesheet"'))))
    assert.match(html, /<style class="etherpad-app-styles" media="not all">/)
    assert.ok(html.includes(expectedCss))
    assert.doesNotMatch(html, /<link rel="stylesheet" href="\/app\.css">/)
  } finally {
    assert.equal(path.dirname(await fs.realpath(data)), await fs.realpath(os.tmpdir()))
    await fs.rm(data, {recursive: true, maxRetries: 3})
  }
})
