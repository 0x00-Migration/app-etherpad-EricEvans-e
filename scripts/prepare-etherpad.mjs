import {execFileSync, spawnSync} from 'node:child_process'
import {createHash, randomUUID} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {createRequire} from 'node:module'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {finished} from 'node:stream/promises'

const projectRoot = path.resolve(import.meta.dirname, '..')
const upstream = path.join(projectRoot, 'upstream', 'etherpad')
const publicRoot = path.join(projectRoot, 'public')
const version = '3.3.22'
const archiveFormat = 2
const revision = '6fd6a8715c1a196087fb21859135e67a0e9125ec'
const marker = '.dopame-etherpad-runtime.json'
const generatedBy = 'scripts/prepare-etherpad.mjs'
const pdfFonts = ['NotoSansSC-Regular.otf', 'NotoSansSC-Bold.otf', 'LICENSE']
  .map((name) => path.join('assets', 'pdf-fonts', name))
const upstreamRequire = createRequire(path.join(upstream, 'src', 'package.json'))

function git(args, cwd = projectRoot) {
  return execFileSync('git', args, {cwd, encoding: 'utf8', windowsHide: true}).trim()
}

function pnpm(args) {
  let command = 'corepack'
  let commandArgs = ['pnpm', ...args]
  if (process.platform === 'win32') {
    // Node cannot execute a .cmd shim directly. Resolve Corepack's companion JS file.
    const shim = execFileSync('where.exe', ['corepack.cmd'], {encoding: 'utf8', windowsHide: true})
      .split(/\r?\n/)[0]
    command = process.execPath
    commandArgs = [path.join(path.dirname(shim), 'node_modules', 'corepack', 'dist', 'corepack.js'), ...commandArgs]
  }
  const result = spawnSync(command, commandArgs, {cwd: upstream, stdio: 'inherit', windowsHide: true})
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`pnpm ${args[0]} failed with status ${result.status}`)
}

async function checkedRemove(parent, name) {
  const realParent = await fs.realpath(parent)
  const target = path.join(realParent, name)
  const stat = await fs.lstat(target)
  if (stat.isSymbolicLink() || !stat.isDirectory() || path.dirname(await fs.realpath(target)) !== realParent) {
    throw new Error(`Refusing to remove unexpected directory ${target}`)
  }
  await fs.rm(target, {recursive: true, maxRetries: 3})
}

async function publishArchive(staged) {
  const destination = path.join(publicRoot, 'etherpad-runtime')
  const backupName = `.etherpad-runtime-${randomUUID()}`
  const backup = path.join(publicRoot, backupName)
  const stat = await fs.lstat(destination).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (stat) {
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Unexpected runtime path: ${destination}`)
    const previous = JSON.parse(await fs.readFile(path.join(destination, marker), 'utf8'))
    if (previous.generatedBy !== generatedBy) throw new Error(`Refusing to replace unmanaged files in ${destination}`)
    await fs.rename(destination, backup)
  }
  try {
    await fs.rename(staged, destination)
  } catch (error) {
    if (stat) await fs.rename(backup, destination)
    throw error
  }
  if (stat) await checkedRemove(publicRoot, backupName)
}

async function hashFile(filename) {
  const hash = createHash('sha256')
  const stream = createReadStream(filename)
  stream.on('data', (chunk) => hash.update(chunk))
  await finished(stream)
  return hash.digest('hex')
}

async function prepare() {
  const manifestFile = path.join(upstream, 'src', 'package.json')
  const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'))
  if (manifest.version !== version || git(['rev-parse', 'HEAD'], upstream) !== revision) {
    throw new Error('Run git submodule update --init --recursive to check out the pinned Etherpad release')
  }
  if (git(['status', '--porcelain', '--untracked-files=no'], upstream)) {
    throw new Error('The Etherpad submodule contains local changes')
  }

  await fs.mkdir(publicRoot, {recursive: true})
  if ((await fs.lstat(publicRoot)).isSymbolicLink()) throw new Error('The public directory must be inside the project')
  const patches = (await fs.readdir(path.join(projectRoot, 'patches'))).filter((name) => name.endsWith('.patch')).sort()
  const fingerprint = createHash('sha256').update(JSON.stringify([archiveFormat, revision, process.platform, process.arch]))
  for (const name of [...patches.map((name) => `patches/${name}`), 'LICENSE', ...pdfFonts]) {
    fingerprint.update(name).update(await fs.readFile(path.join(projectRoot, name)))
  }
  const inputDigest = fingerprint.digest('hex')
  const runtimeDir = path.join(publicRoot, 'etherpad-runtime')
  let current
  try {
    current = JSON.parse(await fs.readFile(path.join(runtimeDir, marker), 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (current?.inputDigest !== inputDigest) {
    await buildArchive(patches, inputDigest)
  } else {
    await fs.access(path.join(runtimeDir, 'runtime.tar.gz'))
    try {
      upstreamRequire.resolve('esbuild')
    } catch {
      pnpm(['install', '--frozen-lockfile'])
    }
    console.log(`Reusing Etherpad ${version} archive`)
  }

  const ui = path.join(publicRoot, 'etherpad-ui')
  await fs.mkdir(ui, {recursive: true})
  for (const [file, source] of Object.entries({
    'app.css': 'src/main.css',
    'dopame-routes.cjs': 'adapter/dopame-routes.cjs', 'changeset.cjs': 'adapter/changeset.cjs',
    'pad-update-signal.cjs': 'adapter/pad-update-signal.cjs',
    'shared-access.cjs': 'adapter/shared-access.cjs',
    'etherpad-icons.woff2': 'upstream/etherpad/src/static/font/fontawesome-etherpad.woff2',
    'etherpad-icons.woff': 'upstream/etherpad/src/static/font/fontawesome-etherpad.woff',
  })) {
    await fs.copyFile(path.resolve(projectRoot, source), path.join(ui, file))
  }
  const fonts = path.join(ui, 'fonts')
  await fs.mkdir(fonts, {recursive: true})
  const upstreamFonts = path.join(upstream, 'src', 'static', 'font')
  for (const font of await fs.readdir(upstreamFonts)) {
    if (/\.(?:otf|ttf|woff2?)$/i.test(font)) await fs.copyFile(path.join(upstreamFonts, font), path.join(fonts, font))
  }
  for (const file of ['PlayfairDisplay.ttf', 'OFL-PlayfairDisplay.txt']) {
    await fs.copyFile(path.join(projectRoot, 'assets', 'editor-fonts', file), path.join(fonts, file))
  }
  const thirdPartyLicenses = path.join(ui, 'THIRD-PARTY-LICENSES')
  await fs.mkdir(thirdPartyLicenses, {recursive: true})
  await fs.copyFile(path.join(projectRoot, 'node_modules', 'marked', 'LICENSE'),
    path.join(thirdPartyLicenses, 'marked-LICENSE.md'))
  const [html, sourceCss, languageScript, revisionDiffScript, redactionScript, appScript] = await Promise.all([
    fs.readFile(path.join(projectRoot, 'index.html'), 'utf8'),
    fs.readFile(path.join(projectRoot, 'src', 'main.css'), 'utf8'),
    fs.readFile(path.join(projectRoot, 'src', 'ui-language.js'), 'utf8'),
    fs.readFile(path.join(projectRoot, 'src', 'revision-diff.cjs'), 'utf8'),
    fs.readFile(path.join(projectRoot, 'src', 'redacted-export.cjs'), 'utf8'),
    fs.readFile(path.join(projectRoot, 'src', 'main.js'), 'utf8'),
  ])
  const markdownBundle = await upstreamRequire('esbuild').build({
    entryPoints: [path.join(projectRoot, 'src', 'markdown.js')],
    bundle: true,
    format: 'iife',
    globalName: 'etherpadMarkdown',
    platform: 'browser',
    target: 'es2022',
    write: false,
  })
  const {code: css} = await upstreamRequire('esbuild').transform(sourceCss, {
    loader: 'css',
    minify: false,
    legalComments: 'inline',
  })
  const stylesheetLink = '<link rel="stylesheet" href="/app.css">'
  if (!html.includes(stylesheetLink)) throw new Error('Etherpad HTML stylesheet link was not found')
  await Promise.all([
    fs.writeFile(path.join(ui, 'index.html'), html.replace(stylesheetLink, `<style class="etherpad-app-styles" media="not all">${css}</style>`)),
    fs.writeFile(path.join(ui, 'app.js'), [languageScript, revisionDiffScript, redactionScript,
      markdownBundle.outputFiles[0].text, appScript].map((source) => source.trimEnd()).join('\n\n')),
  ])
}

async function buildArchive(patches, inputDigest) {
  const tempRoot = await fs.realpath(os.tmpdir())
  const stage = await fs.mkdtemp(path.join(tempRoot, 'etherpad-runtime-'))
  try {
    pnpm(['install', '--frozen-lockfile'])
    const deployed = path.join(stage, 'deploy')
    pnpm(['--filter', 'ep_etherpad-lite', 'deploy', '--prod', '--config.node-linker=hoisted', deployed])
    const tree = path.join(stage, 'tree')
    await fs.mkdir(tree)
    const src = path.join(tree, 'src')
    await fs.rename(deployed, src)
    await fs.rename(path.join(src, 'node_modules'), path.join(tree, 'node_modules'))
    await fs.copyFile(path.join(projectRoot, 'LICENSE'), path.join(tree, 'LICENSE'))
    const fontDirectory = path.join(src, 'node', 'utils', 'pdf-fonts')
    await fs.mkdir(fontDirectory, {recursive: true})
    for (const file of pdfFonts) {
      await fs.copyFile(path.join(projectRoot, file), path.join(fontDirectory, path.basename(file)))
    }
    for (const name of patches) {
      // The staging tree lives outside the repository, so apply operates directly on its files.
      git(['-c', 'core.autocrlf=false', 'apply', path.join(projectRoot, 'patches', name)], tree)
      console.log(`Applied patches/${name}`)
    }

    const staged = await fs.mkdtemp(path.join(publicRoot, '.etherpad-package-'))
    const stagedName = path.basename(staged)
    try {
      const archive = path.join(staged, 'runtime.tar.gz')
      execFileSync('tar', ['-czf', archive, '-C', tree, 'src', 'node_modules', 'LICENSE'], {stdio: 'inherit', windowsHide: true})
      await fs.writeFile(path.join(staged, marker), JSON.stringify({
        generatedBy, version, revision, inputDigest, platform: process.platform, arch: process.arch, sha256: await hashFile(archive),
      }) + '\n')
      await publishArchive(staged)
    } catch (error) {
      if (await fs.lstat(staged).catch((e) => { if (e.code !== 'ENOENT') throw e })) {
        await checkedRemove(publicRoot, stagedName)
      }
      throw error
    }
    console.log(`Prepared Etherpad ${version} for ${process.platform}-${process.arch}`)
  } finally {
    await checkedRemove(tempRoot, path.basename(stage))
  }
}

prepare().catch((error) => {
  console.error(`Etherpad runtime preparation failed: ${error.message}`)
  process.exitCode = 1
})
