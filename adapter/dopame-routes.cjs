'use strict'

const {createRequire} = require('node:module')
const {createHash} = require('node:crypto')
const path = require('node:path')
const fs = require('node:fs')
const makePatch = require('./changeset.cjs')
const createPadUpdateSignal = require('./pad-update-signal.cjs')
const {createSharedAccess} = require('./shared-access.cjs')
const docxMimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'


const validPadId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value)
const bodyFragment = (html) => html.replace(/^<!doctype html><html[^>]*><body>/i, '').replace(/<\/body><\/html>\s*$/i, '')
const fail = (res, error) => {
  if (res.destroyed || res.writableEnded) return
  res.status(400).json({error: error?.message || String(error)})
}
const route = (app, method, url, handler) => {
  app[method](url, (req, res) => Promise.resolve()
    .then(() => handler(req, res))
    .catch((error) => fail(res, error)))
}

module.exports = (app, settings) => {
  const coreRequire = createRequire(path.join(settings.root, 'src', 'package.json'))
  const express = coreRequire('express')
  const api = coreRequire('./node/db/API.ts')
  const pads = coreRequire('./node/db/PadManager.ts')
  const authors = coreRequire('./node/db/AuthorManager.ts')
  const deletionTokens = coreRequire('./node/db/PadDeletionManager.ts')
  const readOnlyManager = coreRequire('./node/db/ReadOnlyManager.ts').default
  const sharedAccess = process.env.DOPAME_ETHERPAD_SHARED === '1'
    ? createSharedAccess({db: coreRequire('./node/db/DB.ts'), pads, readOnlyManager})
    : null
  const serverSettings = coreRequire('./node/utils/Settings')
  const exportHtml = coreRequire('./node/utils/ExportHtml.ts')
  const exportTxt = coreRequire('./node/utils/ExportTxt.ts')
  const {getPadRaw} = coreRequire('./node/utils/ExportEtherpad.ts')
  const {setPadRaw} = coreRequire('./node/utils/ImportEtherpad.ts')
  const {doExport} = coreRequire('./node/handler/ExportHandler.ts')
  const hooks = coreRequire('./static/js/pluginfw/hooks')
  const {_analyzeLine} = coreRequire('./node/utils/ExportHelper.ts')
  const changeset = coreRequire('./static/js/Changeset.ts')
  const {Builder} = coreRequire('./static/js/Builder.ts')
  const {default: AttributeMap} = coreRequire('./static/js/AttributeMap.ts')
  const {collectPadHTML} = coreRequire('./node/utils/ImportHtml.ts')
  const {updatePadClients, sendChatMessageToPadClients} = coreRequire('./node/handler/PadMessageHandler.ts')
  const {ChatMessage} = coreRequire('./static/js/ChatMessage.ts')
  const writes = new Map()
  const padUpdates = createPadUpdateSignal()
  const activePresence = new Map()

  function writePad(padId, operation) {
    const current = (writes.get(padId) || Promise.resolve()).then(operation)
    const settled = current.catch(() => {})
    writes.set(padId, settled)
    settled.then(() => { if (writes.get(padId) === settled) writes.delete(padId) })
    return current
  }

  async function snapshot(padId) {
    const {revisions: head} = await api.getRevisionsCount(padId)
    const [{html}, authorHtml, {chatHead}] = await Promise.all([
      api.getHTML(padId, String(head)),
      exportedHtml(padId, head),
      api.getChatHead(padId),
    ])
    return {padId, html: bodyFragment(html), authorHtml: bodyFragment(authorHtml), revisionCount: head + 1, chatHead}
  }

  async function revisionData(padId) {
    const pad = await pads.getPad(padId)
    const head = pad.getHeadRevisionNumber()
    const authorMap = new Map()
    const palette = authors.getColorPalette()
    await Promise.all(pad.getAllAuthors().map(async (authorId) => {
      const author = await authors.getAuthor(authorId)
      if (author) {
        const color = palette[author.colorId] || author.colorId
        authorMap.set(authorId, {name: author.name || '协作者', color})
      }
    }))
    const revisions = await Promise.all(Array.from({length: head + 1}, async (_, revision) => {
      const [timestamp, authorId] = await Promise.all([
        pad.getRevisionDate(revision),
        pad.getRevisionAuthor(revision),
      ])
      return {
        revision,
        timestamp,
        author: authorMap.get(authorId)?.name || '协作者',
        authorColor: authorMap.get(authorId)?.color || null,
      }
    }))
    return revisions
  }

  async function exportedHtml(padId, revision) {
    const pad = await pads.getPad(padId)
    const atext = revision == null
      ? pad.atext
      : await pad.getInternalRevisionAText(Number(revision))
    const colors = await pad.getAllAuthorColors()
    return exportHtml.getHTMLFromAtext(pad, atext, colors, true)
  }

  async function readUpdateState(padId) {
    await writes.get(padId)
    const [{revisions}, {chatHead}] = await Promise.all([
      api.getRevisionsCount(padId),
      api.getChatHead(padId),
    ])
    return {revision: revisions, chatHead}
  }

  async function readMessages(padId, after, head) {
    const start = Math.max(0, after + 1)
    if (head < start) return []
    const pad = await pads.getPad(padId)
    const messages = []
    for (let index = start; index <= head; index += 100) {
      const length = Math.min(100, head - index + 1)
      const page = await Promise.all(Array.from({length}, async (_, offset) => {
        const message = await pad.getChatMessage(index + offset)
        if (!message) return null
        return {
          ...message,
          index: index + offset,
          userName: message.displayName,
        }
      }))
      messages.push(...page.filter(Boolean))
    }
    return messages
  }

  function waitForPadUpdate(subscription, req, res) {
    let timeout
    let onDisconnect
    const disconnected = new Promise((resolve) => {
      onDisconnect = resolve
      req.once('aborted', onDisconnect)
      res.once('close', onDisconnect)
    })
    const expired = new Promise((resolve) => { timeout = setTimeout(resolve, 15_000) })
    return Promise.race([subscription.promise, disconnected, expired]).finally(() => {
      clearTimeout(timeout)
      req.off('aborted', onDisconnect)
      res.off('close', onDisconnect)
    })
  }

  const authorFor = async (body, fallbackName = 'Dopame User') => {
    const mapper = body?.mapper
    if (typeof mapper !== 'string' || mapper.length < 8 || mapper.length > 160) {
      throw new Error('A valid author mapper is required')
    }
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 128) : ''
    const author = await api.createAuthorIfNotExistsFor(mapper, name || fallbackName)
    return author.authorID
  }

  function presenceKey({mapper, sessionId = null} = {}) {
    if (sessionId !== null && (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,96}$/.test(sessionId))) {
      throw new Error('Invalid presence session')
    }
    return JSON.stringify([mapper, sessionId])
  }

  async function rejectReadOnly(padId, body) {
    const readOnlyId = body?.readOnlyId
    if (!readOnlyId) return
    if (readOnlyId !== await readOnlyManager.getReadOnlyId(padId)) {
      throw new Error('Invalid read-only link')
    }
    throw new Error('This Pad is read-only')
  }

  async function resolvePadContext(value) {
    if (!readOnlyManager.isReadOnlyId(value)) return {padId: value, readOnlyId: null}
    const padId = await readOnlyManager.getPadId(value)
    if (!padId) throw new Error('Read-only Pad does not exist')
    return {padId, readOnlyId: value}
  }

  async function requirePadCreator(padId, body) {
    const pad = await pads.getPad(padId)
    const authorId = await authorFor(body)
    if (await pad.getRevisionAuthor(0) !== authorId) throw new Error('Only the Pad creator can perform this action')
    return {pad, authorId}
  }

  app.use(express.json({limit: '2mb'}))
  app.use('/dopame/api/pads/:padId/archive', express.text({
    type: 'application/x-etherpad',
    limit: serverSettings.importMaxFileSize,
  }))
  app.use('/dopame/api/pads/:padId/import', express.raw({
    type: docxMimeType,
    limit: serverSettings.importMaxFileSize,
  }))
  if (sharedAccess) app.use('/dopame/api', async (req, res, next) => {
    const mapper = sharedAccess.authorMapper(req.get('X-Etherpad-Session'))
    if (!mapper) return res.status(401).json({error: 'An Etherpad author session is required'})
    const padId = /^\/pads\/([A-Za-z0-9_-]{1,64})(?:\/|$)/.exec(req.path)?.[1]
    const isCreate = req.method === 'POST' && req.path === '/pads'
    const isReadOnlyLookup = req.method === 'GET' && /^\/read-only\/r\.[A-Za-z0-9]+$/.test(req.path)
    if (!padId && !isCreate && !isReadOnlyLookup) return res.sendStatus(404)
    const isArchiveCreation = req.method === 'POST' && req.path === `/pads/${padId}/archive`
    if (padId && !isArchiveCreation && !await sharedAccess.canAccess(padId, req.method, {
      editKey: req.get('X-Etherpad-Edit-Key'), readOnlyId: req.get('X-Etherpad-Read-Only'),
    })) return res.status(403).json({error: 'A valid Pad share link is required for this action'})

    req.etherpadMapper = mapper
    req.headers['x-etherpad-mapper'] = mapper
    if (req.is('application/json') && req.body && typeof req.body === 'object') req.body.mapper = mapper
    next()
  })
  const uiRoot = process.env.DOPAME_APP_WEB
  const sourceHtml = fs.readFileSync(path.join(uiRoot, 'index.html'), 'utf8')
  const homeHtml = sharedAccess ? sourceHtml.replace('<html ', '<html data-shared-etherpad="true" ') : sourceHtml
  const appScript = fs.readFileSync(path.join(uiRoot, 'app.js'), 'utf8')
  const appStyle = fs.readFileSync(path.join(uiRoot, 'app.css'), 'utf8')
  const etherpadIconsWoff2 = fs.readFileSync(path.join(uiRoot, 'etherpad-icons.woff2'))
  const etherpadIconsWoff = fs.readFileSync(path.join(uiRoot, 'etherpad-icons.woff'))
  app.get(['/', '/app/etherpad/'], (_req, res) => res.type('html').send(homeHtml))
  app.get('/read-only/:readOnlyId', async (req, res, next) => {
    try {
      const {padId, readOnlyId} = await resolvePadContext(req.params.readOnlyId)
      if (!await pads.doesPadExist(padId)) return res.sendStatus(404)
      const escapedPadId = padId.replace(/[&"<>]/g, (character) => ({'&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;'}[character]))
      res.type('html').send(homeHtml.replace('<body>', `<body data-pad-id="${escapedPadId}" data-read-only-id="${readOnlyId}">`))
    } catch (error) { next(error) }
  })
  app.get('/app.js', (_req, res) => res.type('application/javascript').send(appScript))
  app.get('/app.css', (_req, res) => res.type('text/css').send(appStyle))
  app.get('/etherpad-icons.woff2', (_req, res) => res.type('font/woff2').send(etherpadIconsWoff2))
  app.get('/etherpad-icons.woff', (_req, res) => res.type('font/woff').send(etherpadIconsWoff))
  app.use('/editor-fonts', express.static(path.join(uiRoot, 'fonts')))

  async function createPad(req, res) {
    const {padId, initialHtml} = req.body || {}
    if (!validPadId(padId)) throw new Error('Pad 名称仅支持 1–64 位字母、数字、下划线和连字符')
    if (initialHtml !== undefined && (typeof initialHtml !== 'string' || initialHtml.length > 1_000_000)) {
      throw new Error('Pad HTML is missing or too large')
    }
    let source
    if (req.params.padId) {
      const {padId: sourceId} = req.params
      const {revision} = req.body
      if (!validPadId(sourceId) || !Number.isSafeInteger(revision) || revision < 0) throw new Error('Invalid source Pad or revision')
      await rejectReadOnly(sourceId, req.body)
      await writes.get(sourceId)
      if (!await pads.doesPadExist(sourceId)) throw new Error('Pad does not exist')
      const pad = await pads.getPad(sourceId)
      if (revision > pad.getHeadRevisionNumber()) throw new Error('Revision does not exist')
      source = {atext: await pad.getInternalRevisionAText(revision), pool: pad.pool}
    }
    const initialized = source || initialHtml !== undefined
    const authorId = await authorFor(req.body)
    const result = await writePad(padId, async () => {
      if (await pads.doesPadExist(padId)) {
        if (initialized) return {conflict: true}
        if (!sharedAccess) return {created: false, deletionToken: null}
        const pad = await pads.getPad(padId)
        if (await pad.getRevisionAuthor(0) !== authorId) throw new Error('Open this Pad using its share link')
        const editKey = await sharedAccess.existingEditKey(padId) || await sharedAccess.issueEditKey(padId)
        return {created: false, deletionToken: null, editKey}
      }
      const {deletionToken} = await api.createPad(padId, '', authorId)
      try {
        if (initialized) {
          const pad = await pads.getPad(padId)
          const base = pad.atext
          const next = source ? changeset.makeAText(source.atext.text, changeset.mapAttribNumbers(source.atext.attribs, (index) => {
            const attribute = source.pool.getAttrib(index)
            if (!attribute) return false
            return pad.pool.putAttrib(attribute[0] === 'author' ? ['author', authorId] : attribute)
          })) : await collectEditedText(pad, initialHtml, authorId)
          const edit = makePatch({base, next, pool: pad.pool, changeset, AttributeMap, Builder})
          await pad.appendRevision(changeset.checkRep(edit), authorId)
        }
        const editKey = await sharedAccess?.issueEditKey(padId)
        return {created: true, deletionToken, editKey}
      } catch (error) {
        if (initialized) await api.deletePad(padId, deletionToken ?? undefined)
        throw error
      }
    })
    if (result.conflict) return res.status(409).json({error: 'A Pad with this name already exists'})
    const snapshotValue = await snapshot(padId)
    res.status(result.created ? 201 : 200).json({
      ...snapshotValue,
      created: result.created,
      deletionToken: result.deletionToken,
      editKey: result.editKey,
    })
  }

  route(app, 'post', '/dopame/api/pads', createPad)
  route(app, 'post', '/dopame/api/pads/:padId/copy-revision', createPad)

  route(app, 'get', '/dopame/api/pads/:padId/access', async (req, res) => {
    const padId = req.query.id || req.params.padId
    const requestedReadOnlyId = req.query.readOnlyId
    if (requestedReadOnlyId) {
      const resolved = await resolvePadContext(requestedReadOnlyId)
      if (resolved.padId !== padId) throw new Error('Read-only Pad token is invalid')
      return res.json(resolved)
    }
    res.json({padId, readOnlyId: null})
  })

  route(app, 'get', '/dopame/api/read-only/:readOnlyId', async (req, res) => {
    const context = await resolvePadContext(req.params.readOnlyId)
    if (!context.readOnlyId || !await pads.doesPadExist(context.padId)) throw new Error('Read-only Pad does not exist')
    res.json(context)
  })

  route(app, 'get', '/dopame/api/pads/:padId', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    const padId = req.params.padId
    await writes.get(padId)
    const {revisions: head} = await api.getRevisionsCount(padId)
    if (String(head + 1) === req.query.since) return res.status(204).end()
    res.json(await snapshot(padId))
  })

  route(app, 'get', '/dopame/api/pads/:padId/updates', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    const afterRevision = Number(req.query.revision ?? -1)
    const afterChat = Number(req.query.chatAfter ?? -1)
    if (!Number.isSafeInteger(afterRevision) || afterRevision < -1) throw new Error('Invalid revision cursor')
    if (!Number.isSafeInteger(afterChat) || afterChat < -1) throw new Error('Invalid chat cursor')

    const padId = req.params.padId
    let current = await readUpdateState(padId)
    if (current.revision <= afterRevision && current.chatHead <= afterChat) {
      const subscription = padUpdates.subscribe(padId)
      try {
        current = await readUpdateState(padId)
        if (current.revision <= afterRevision && current.chatHead <= afterChat) {
          await waitForPadUpdate(subscription, req, res)
        }
        if (req.aborted || res.destroyed) return
        current = await readUpdateState(padId)
      } finally {
        subscription.cancel()
      }
    }
    if (req.aborted || res.destroyed) return

    const hasPadUpdate = current.revision > afterRevision
    const messages = await readMessages(padId, afterChat, current.chatHead)
    if (!hasPadUpdate && messages.length === 0) return res.status(204).end()

    const update = {
      revisionCount: current.revision + 1,
      chatHead: current.chatHead,
      messages,
    }
    if (hasPadUpdate) {
      const [{html}, authorHtml] = await Promise.all([
        api.getHTML(padId, String(current.revision)),
        exportedHtml(padId, String(current.revision)),
      ])
      update.html = bodyFragment(html)
      update.authorHtml = bodyFragment(authorHtml)
    }
    res.json(update)
  })

  async function collectEditedText(pad, html, authorId) {
    const text = await collectPadHTML(pad, html, authorId)
    if (!text.text.endsWith('\n\n')) return text
    const trim = new Builder(text.text.length)
    trim.keepText(text.text.slice(0, -2))
    trim.remove(1, 1)
    trim.keepText('\n')
    return changeset.applyToAText(changeset.checkRep(trim.toString()), text, pad.pool)
  }

  async function planSave(pad, {baseRevision, head, snapshots, authorId, saveId, draft}) {
    const pool = pad.pool
    const base = await pad.getInternalRevisionAText(baseRevision)
    let local = base
    let remote = changeset.identity(base.text.length)
    if (draft) {
      local = await collectEditedText(pad, draft.html, authorId)
      remote = changeset.checkRep(draft.rebase)
      if (changeset.applyToText(remote, local.text) !== base.text) {
        throw new Error('Editor draft does not match the saved Pad')
      }
    }
    const digest = saveId && createHash('sha256').update(JSON.stringify([baseRevision, draft, snapshots])).digest('hex')
    const intervening = []
    const saved = new Map()
    for (let revision = baseRevision + 1; revision <= head; revision++) {
      const record = await pad.getRevision(revision)
      const receipt = record.meta.dopameSave
      if (saveId && receipt?.id === saveId && record.meta.author === authorId) {
        if (receipt.digest !== digest) throw new Error('Save ID already has different content')
        saved.set(receipt.step, {position: intervening.length, revision})
      }
      intervening.push(record.changeset)
    }

    const edits = []
    const receipts = [...saved.values()]
    let cursor = 0
    let nextReceipt = 0
    for (const [step, html] of snapshots.entries()) {
      const committed = saved.get(step)
      const boundary = receipts[nextReceipt]?.position ?? intervening.length
      while (cursor < boundary) remote = changeset.compose(remote, intervening[cursor++], pool)

      const next = await collectEditedText(pad, html, authorId)
      const localEdit = makePatch({base: local, next, pool, changeset, AttributeMap, Builder})
      const edit = changeset.follow(remote, localEdit, false, pool)
      remote = changeset.follow(localEdit, remote, true, pool)
      local = next

      if (committed) {
        if (intervening[cursor] !== edit) throw new Error('Saved edit no longer matches the request')
        cursor++
        nextReceipt++
      } else if (cursor < intervening.length && !changeset.isIdentity(edit)) {
        throw new Error('A previous edit in the save request is missing')
      }
      edits.push({edit, revision: committed?.revision ?? null, receipt: saveId ? {id: saveId, step, digest} : undefined})
    }
    return {edits, rebase: changeset.isIdentity(remote) ? null : remote}
  }

  route(app, 'put', '/dopame/api/pads/:padId', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    await rejectReadOnly(req.params.padId, req.body)
    const {html, baseRevision, checkpoints = [], saveId, draft} = req.body || {}
    if (!Array.isArray(checkpoints) || checkpoints.length > 100) throw new Error('Invalid save checkpoints')
    const snapshots = [...checkpoints, html]
    const validHtml = (value) => typeof value === 'string' && value.length <= 1_000_000
    if (!snapshots.every(validHtml)) throw new Error('Pad HTML is missing or too large')
    if (saveId !== undefined && (typeof saveId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(saveId))) {
      throw new Error('Invalid save ID')
    }
    if (draft && (!validHtml(draft.html) || typeof draft.rebase !== 'string')) throw new Error('Invalid editor draft')
    if (!Number.isSafeInteger(baseRevision) || baseRevision < 0) throw new Error('Invalid base revision')
    const authorId = await authorFor(req.body)
    const {padId} = req.params

    const result = await writePad(padId, async () => {
      if (!await pads.doesPadExist(padId)) throw new Error('Pad does not exist')
      const pad = await pads.getPad(padId)
      const head = pad.getHeadRevisionNumber()
      if (baseRevision > head) throw new Error('Invalid base revision')
      if (req.body.requireCurrentRevision && baseRevision !== head) {
        throw new Error('The Pad changed while applying undo')
      }
      const {edits, rebase} = await planSave(pad, {baseRevision, head, snapshots, authorId, saveId, draft})
      const editRevisions = []
      try {
        for (const {edit, revision, receipt} of edits) {
          if (revision != null) {
            editRevisions.push(revision)
            continue
          }
          const before = pad.getHeadRevisionNumber()
          const saved = await pad.appendRevision(changeset.checkRep(edit), authorId, receipt)
          editRevisions.push(saved === before ? null : saved)
        }
        if (pad.getHeadRevisionNumber() !== head) await updatePadClients(pad)
        return {
          ...await snapshot(padId),
          priorRevision: head,
          editRevision: editRevisions.at(-1),
          editRevisions,
          rebase,
        }
      } catch (error) {
        // A retry reuses the same save ID to recover any completed checkpoints.
        res.status(503).json({error: error.message})
        return null
      } finally {
        if (pad.getHeadRevisionNumber() !== head) padUpdates.notify(padId)
      }
    })
    if (result) res.json(result)
  })

  route(app, 'post', '/dopame/api/pads/:padId/undo', async (req, res) => {
    const {padId} = req.params
    if (!validPadId(padId)) throw new Error('Invalid Pad name')
    await rejectReadOnly(padId, req.body)
    const authorId = await authorFor(req.body)
    const {firstRevision, lastRevision} = req.body
    if (!Number.isSafeInteger(firstRevision) || !Number.isSafeInteger(lastRevision) ||
      firstRevision < 1 || lastRevision < firstRevision) throw new Error('Invalid edit revisions')

    const result = await writePad(padId, async () => {
      if (!await pads.doesPadExist(padId)) throw new Error('Pad does not exist')
      const pad = await pads.getPad(padId)
      const head = pad.getHeadRevisionNumber()
      if (lastRevision > head) throw new Error('Edit revision does not exist')
      let original
      for (let revision = firstRevision; revision <= lastRevision; revision++) {
        if (await pad.getRevisionAuthor(revision) !== authorId) throw new Error('Cannot undo another author’s edit')
        const step = await pad.getRevisionChangeset(revision)
        original = original ? changeset.compose(original, step, pad.pool) : step
      }
      const before = await pad.getInternalRevisionAText(firstRevision - 1)
      const inverse = changeset.inverse(
        original, changeset.splitTextLines(before.text),
        changeset.splitAttributionLines(before.attribs, before.text), pad.pool,
      )
      // Redo can restore text that had its author colors cleared.
      const {oldLen, charBank, ops} = changeset.unpack(inverse)
      const builder = new Builder(oldLen)
      let inserted = 0
      for (const op of changeset.deserializeOps(ops)) {
        if (op.opcode === '+') {
          const attributes = AttributeMap.fromString(op.attribs, pad.pool)
          const text = charBank.slice(inserted, inserted + op.chars)
          if (!attributes.get('author') && op.lines !== op.chars) attributes.set('author', authorId)
          builder.insert(text, attributes.toString())
          inserted += op.chars
        } else if (op.opcode === '=') {
          builder.keep(op.chars, op.lines, op.attribs)
        } else {
          builder.remove(op.chars, op.lines)
        }
      }
      let edit = builder.toString()
      for (let revision = lastRevision + 1; revision <= head; revision++) {
        edit = changeset.follow(await pad.getRevisionChangeset(revision), edit, false, pad.pool)
      }
      const revision = await pad.appendRevision(changeset.checkRep(edit), authorId)
      if (revision !== head) await updatePadClients(pad)
      return {...await snapshot(padId), priorRevision: head, editRevision: revision === head ? null : revision}
    })
    if (result.editRevision != null) padUpdates.notify(padId)
    res.json(result)
  })

  function clearAuthorAttributes(pad, base, selection) {
    const builder = new Builder(base.text.length)
    const clear = [['author', '']]
    if (selection == null) {
      return builder.keepText(base.text.slice(0, -1), clear, pad.pool).toString()
    }
    const {start, end, text} = selection
    if (typeof text !== 'string' || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start < 0 || end <= start || end > text.length) {
      throw new Error('Invalid authorship selection')
    }
    // Match DOM text offsets without counting Etherpad's list markers or line separators.
    const lines = changeset.splitTextLines(base.text)
    const attributes = changeset.splitAttributionLines(base.attribs, base.text)
    const visible = []
    let documentOffset = 0
    let textOffset = 0
    let kept = 0
    for (const [index, line] of lines.entries()) {
      const content = _analyzeLine(line.slice(0, -1), attributes[index], pad.pool).text
      visible.push(content.replace(/\f/g, '').replace(/\u00a0/g, ' '))
      const contentOffset = documentOffset + line.length - 1 - content.length
      const parts = content.split('\f')
      let partOffset = contentOffset
      for (const part of parts) {
        const first = Math.max(start - textOffset, 0)
        const last = Math.min(end - textOffset, part.length)
        if (first < last) {
          builder.keepText(base.text.slice(kept, partOffset + first))
          builder.keepText(part.slice(first, last), clear, pad.pool)
          kept = partOffset + last
        }
        textOffset += part.length
        partOffset += part.length + 1
      }
      documentOffset += line.length
    }
    if (visible.join('') !== text.replace(/\u00a0/g, ' ')) throw new Error('The selection no longer matches this revision')
    return builder.toString()
  }

  route(app, 'post', '/dopame/api/pads/:padId/authorship', async (req, res) => {
    const {padId} = req.params
    if (!validPadId(padId)) throw new Error('Invalid pad name')
    await rejectReadOnly(padId, req.body)
    const authorId = await authorFor(req.body)
    const {baseRevision, selection, undoRevision} = req.body
    const result = await writePad(padId, async () => {
      if (!await pads.doesPadExist(padId)) throw new Error('Pad does not exist')
      const pad = await pads.getPad(padId)
      const head = pad.getHeadRevisionNumber()
      let fromRevision = baseRevision
      let edit
      if (undoRevision === undefined) {
        if (!Number.isSafeInteger(fromRevision) || fromRevision < 0 || fromRevision > head) {
          throw new Error('Invalid base revision')
        }
        edit = clearAuthorAttributes(pad, await pad.getInternalRevisionAText(fromRevision), selection)
      } else {
        if (!Number.isSafeInteger(undoRevision) || undoRevision < 1 || undoRevision > head ||
          await pad.getRevisionAuthor(undoRevision) !== authorId) {
          throw new Error('Invalid authorship revision')
        }
        const original = await pad.getRevisionChangeset(undoRevision)
        for (const op of changeset.deserializeOps(changeset.unpack(original).ops)) {
          const attributes = AttributeMap.fromString(op.attribs, pad.pool)
          if (op.opcode !== '=' || [...attributes.keys()].some((key) => key !== 'author')) {
            throw new Error('The revision changes more than authorship')
          }
        }
        const before = await pad.getInternalRevisionAText(undoRevision - 1)
        const lines = changeset.splitTextLines(before.text)
        const attributes = changeset.splitAttributionLines(before.attribs, before.text)
        edit = changeset.inverse(original, lines, attributes, pad.pool)
        fromRevision = undoRevision
      }
      for (let revision = fromRevision + 1; revision <= head; revision++) {
        edit = changeset.follow(await pad.getRevisionChangeset(revision), edit, false, pad.pool)
      }
      const revision = await pad.appendRevision(changeset.checkRep(edit), authorId)
      if (revision !== head) await updatePadClients(pad)
      return {...await snapshot(padId), priorRevision: head, authorshipRevision: revision === head ? null : revision}
    })
    if (result.authorshipRevision != null) padUpdates.notify(padId)
    res.json(result)
  })

  route(app, 'get', '/dopame/api/pads/:padId/timeslider', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    const padId = req.params.padId
    const [{revisions}, {savedRevisions}] = await Promise.all([
      api.getRevisionsCount(padId),
      api.listSavedRevisions(padId),
    ])
    const timeline = await revisionData(padId)
    res.json({revision: revisions, authors: timeline, savedRevisions})
  })

  route(app, 'get', '/dopame/api/pads/:padId/author-colors', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid Pad name')
    const pad = await pads.getPad(req.params.padId)
    res.json({colors: await pad.getAllAuthorColors()})
  })

  route(app, 'post', '/dopame/api/pads/:padId/saved-revisions', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    await rejectReadOnly(req.params.padId, req.body)
    const revision = req.body?.revision
    if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('Invalid revision number')
    const saved = await writePad(req.params.padId, async () => {
      const pad = await pads.getPad(req.params.padId)
      if (revision > pad.getHeadRevisionNumber()) throw new Error('Revision does not exist')
      const authorId = await authorFor(req.body)
      return pad.addSavedRevision(revision, authorId, req.body?.label)
    })
    if (saved) padUpdates.notify(req.params.padId)
    res.status(saved ? 201 : 200).json({saved: !!saved})
  })

  route(app, 'get', '/dopame/api/pads/:padId/settings', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    const pad = await pads.getPad(req.params.padId)
    const mapper = req.etherpadMapper || req.query.mapper
    const authorId = typeof mapper === 'string' ? await authorFor({mapper, name: req.query.name}) : null
    const firstAuthor = await pad.getRevisionAuthor(0)
    const options = pad.getPadSettings()
    res.json({
      enablePadWideSettings: !!serverSettings.enablePadWideSettings,
      canEditPadSettings: !!serverSettings.enablePadWideSettings && firstAuthor === authorId,
      canDeletePad: firstAuthor === authorId,
      canDeleteWithoutToken: firstAuthor === authorId,
      canDeleteWithToken: !serverSettings.requireAuthentication && !serverSettings.allowPadDeletionByAllUsers,
      options,
      enforceSettings: options.enforceSettings,
    })
  })

  route(app, 'put', '/dopame/api/pads/:padId/settings', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    await rejectReadOnly(req.params.padId, req.body)
    const requested = req.body?.options
    if (!requested || typeof requested !== 'object' || Array.isArray(requested)) throw new Error('Pad settings are invalid')
    const padId = req.params.padId
    const updated = await writePad(padId, async () => {
      const {pad} = await requirePadCreator(padId, req.body)
      if (!serverSettings.enablePadWideSettings) throw new Error('Pad-wide settings are disabled')
      pad.setPadSettings(requested)
      await pad.saveToDatabase()
      return {
        canEditPadSettings: true,
        options: pad.getPadSettings(),
      }
    })
    padUpdates.notify(padId)
    res.json(updated)
  })

  route(app, 'get', '/dopame/api/pads/:padId/share', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    const readOnlyId = await readOnlyManager.getReadOnlyId(req.params.padId)
    res.json({readOnlyId})
  })

  route(app, 'get', '/dopame/api/pads/:padId/authors', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid Pad name')
    const mapper = req.etherpadMapper || req.query.mapper
    if (typeof mapper !== 'string' || mapper.length < 8 || mapper.length > 160) throw new Error('A valid author mapper is required')
    const pad = await pads.getPad(req.params.padId)
    const [selfId, colorPalette, colors] = await Promise.all([
      authorFor({mapper, name: req.query.name}),
      authors.getColorPalette(),
      pad.getAllAuthorColors(),
    ])
    const self = await authors.getAuthor(selfId)
    let presence = activePresence.get(req.params.padId)
    if (!presence) activePresence.set(req.params.padId, presence = new Map())
    for (const [key, entry] of presence) if (Date.now() - entry.lastSeen > 15_000) presence.delete(key)
    const contributors = new Map()
    for (const entry of presence.values()) {
      const current = contributors.get(entry.authorId)
      if (current && current.lastSeen > entry.lastSeen) continue
      const color = colors[entry.authorId] || colorPalette[entry.colorId] || '#9aa5b1'
      contributors.set(entry.authorId, {id: entry.authorId, mapper: entry.mapper, name: entry.name, color, active: true, lastSeen: entry.lastSeen})
    }
    res.json({
      self: {name: self?.name || '', colorId: self?.colorId ?? 0},
      palette: colorPalette,
      contributors: [...contributors.values()].map(({lastSeen, ...entry}) => entry),
    })
  })

  route(app, 'put', '/dopame/api/pads/:padId/author', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid Pad name')
    await rejectReadOnly(req.params.padId, req.body)
    const authorId = await authorFor(req.body)
    const name = authors.sanitizeAuthorName(req.body.name)
    const colorId = Number(req.body.colorId)
    if (name) await authors.setAuthorName(authorId, name)
    if (Number.isInteger(colorId) && colorId >= 0 && colorId < authors.getColorPalette().length) {
      await authors.setAuthorColorId(authorId, colorId)
    }
    res.json({name: await authors.getAuthorName(authorId), colorId: await authors.getAuthorColorId(authorId)})
  })

  route(app, 'post', '/dopame/api/pads/:padId/presence', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid Pad name')
    if (req.body?.readOnlyId) throw new Error('Read-only viewers are not Pad participants')
    const key = presenceKey(req.body)
    const mapper = req.body?.mapper
    const authorId = await authorFor(req.body)
    const author = await authors.getAuthor(authorId)
    let presence = activePresence.get(req.params.padId)
    if (!presence) activePresence.set(req.params.padId, presence = new Map())
    presence.set(key, {mapper, authorId, name: author?.name || req.body?.name || '协作者', colorId: author?.colorId ?? 0, lastSeen: Date.now()})
    res.status(204).end()
  })

  route(app, 'delete', '/dopame/api/pads/:padId/presence', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid Pad name')
    activePresence.get(req.params.padId)?.delete(presenceKey(req.body))
    res.status(204).end()
  })

  route(app, 'post', '/dopame/api/pads/:padId/delete', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    await rejectReadOnly(req.params.padId, req.body)
    const token = req.body?.token
    if (typeof token !== 'string' || !await deletionTokens.isValidDeletionToken(req.params.padId, token)) throw new Error('The Pad deletion token is invalid')
    await api.deletePad(req.params.padId, token)
    padUpdates.notify(req.params.padId)
    res.status(204).end()
  })

  route(app, 'delete', '/dopame/api/pads/:padId/delete', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    await rejectReadOnly(req.params.padId, req.body)
    await requirePadCreator(req.params.padId, req.body)
    await api.deletePad(req.params.padId)
    activePresence.delete(req.params.padId)
    padUpdates.notify(req.params.padId)
    res.status(204).end()
  })

  route(app, 'post', '/dopame/api/pads/:padId/archive', async (req, res) => {
    const {padId} = req.params
    if (!validPadId(padId)) throw new Error('Invalid Pad name')
    const authorId = await authorFor({mapper: req.get('x-etherpad-mapper')}, '')
    const result = await writePad(padId, async () => {
      if (await pads.doesPadExist(padId)) {
        return {conflict: true}
      }
      let records
      try {
        records = JSON.parse(req.body)
      } catch {
        throw new Error('Invalid Etherpad archive')
      }
      if (!records || typeof records !== 'object' || Array.isArray(records)) throw new Error('Invalid Etherpad archive')
      const keys = Object.keys(records)
      const rootKeys = keys.filter((key) => /^pad:[^:]+$/.test(key))
      const archive = records[rootKeys[0]]
      if (rootKeys.length !== 1 || typeof archive?.atext?.text !== 'string' ||
        !Number.isSafeInteger(archive.head) || archive.head < 0 ||
        !Number.isSafeInteger(archive.chatHead) || archive.chatHead < -1 ||
        archive.head + archive.chatHead + 3 > keys.length) {
        throw new Error('Invalid Etherpad archive')
      }
      await setPadRaw(padId, req.body, authorId)
      const deletionToken = serverSettings.requireAuthentication || serverSettings.allowPadDeletionByAllUsers
        ? null
        : await deletionTokens.createDeletionTokenIfAbsent(padId)
      const editKey = await sharedAccess?.issueEditKey(padId)
      return {padId, deletionToken, editKey}
    })
    if (result.conflict) return res.status(409).json({error: 'A Pad with this name already exists'})
    res.status(201).json(result)
  })

  route(app, 'post', '/dopame/api/pads/:padId/import', async (req, res) => {
    const {padId} = req.params
    if (!validPadId(padId)) throw new Error('Invalid Pad name')
    const isDocx = req.is(docxMimeType)
    const identity = isDocx
      ? {mapper: req.get('X-Etherpad-Mapper'), readOnlyId: req.get('X-Etherpad-Read-Only')}
      : req.body
    await rejectReadOnly(padId, identity)
    let html
    let singleRevision = false
    if (isDocx) {
      if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Error('Import file is missing or too large')
      const {docxBufferToHtml} = coreRequire('./node/utils/ImportDocxNative.ts')
      const {separateAdjacentHeadingBlocks} = coreRequire('./node/utils/ExportSanitizeHtml.ts')
      try {
        html = await docxBufferToHtml(req.body)
      } catch {
        throw new Error('Could not read the DOCX file')
      }
      if (!hooks.callAll('ccRegisterBlockElements').includes('h1')) html = separateAdjacentHeadingBlocks(html)
    } else {
      const {content, format} = req.body || {}
      if (typeof content !== 'string' || content.length > 1_000_000) throw new Error('Import file is missing or too large')
      if (format === 'html' || format === 'markdown-html') {
        html = content
        singleRevision = format === 'markdown-html'
      }
      else if (format === 'text') {
        html = content.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replace(/\r\n?|\n/g, '<br>')
      } else throw new Error('Import format must be HTML, plain text or DOCX')
    }
    const authorId = await authorFor(identity, isDocx ? '' : 'Dopame User')
    const result = await writePad(padId, async () => {
      if (singleRevision) {
        if (!await pads.doesPadExist(padId)) throw new Error('Pad does not exist')
        const pad = await pads.getPad(padId)
        const next = await collectEditedText(pad, html, authorId)
        await pad.appendRevision(makePatch({base: pad.atext, next, pool: pad.pool, changeset, AttributeMap, Builder}), authorId)
        await updatePadClients(pad)
      } else await api.setHTML(padId, html, authorId)
      return snapshot(padId)
    })
    padUpdates.notify(padId)
    res.json(result)
  })

  route(app, 'get', '/dopame/api/pads/:padId/revisions/:revision', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    const revision = Number(req.params.revision)
    if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('Invalid revision number')
    const padId = req.params.padId
    if (!await pads.doesPadExist(padId)) throw new Error('Pad does not exist')
    const pad = await pads.getPad(padId)
    if (revision > pad.getHeadRevisionNumber()) throw new Error('Revision does not exist')
    if (req.query.lines === '1') {
      const {text, attribs} = await pad.getInternalRevisionAText(revision)
      const attributes = changeset.splitAttributionLines(attribs, text)
      const lines = changeset.splitTextLines(text).map((line, index) => {
        return _analyzeLine(line.slice(0, -1), attributes[index], pad.pool).text
      })
      return res.json({lines})
    }
    const includeAuthors = req.query.authors === '1'
    const [atext, record, colors] = await Promise.all([
      pad.getInternalRevisionAText(revision),
      includeAuthors ? pad.getRevision(revision) : null,
      includeAuthors ? pad.getAllAuthorColors() : null,
    ])
    const {author: authorId, timestamp} = record?.meta || {}
    const author = authorId ? await authors.getAuthor(authorId) : null
    const html = bodyFragment(await exportHtml.getHTMLFromAtext(pad, atext, colors, true))
    res.json({
      revision,
      timestamp: timestamp ?? null,
      author: includeAuthors ? author?.name || '协作者' : null,
      html,
      authorHtml: html,
      text: atext.text,
    })
  })

  route(app, 'post', '/dopame/api/pads/:padId/restore', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    await rejectReadOnly(req.params.padId, req.body)
    const revision = Number(req.body?.revision)
    if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('Invalid revision number')
    const authorId = await authorFor(req.body)
    await writePad(req.params.padId, () => api.restoreRevision(req.params.padId, revision, authorId))
    padUpdates.notify(req.params.padId)
    res.json({ok: true})
  })

  route(app, 'get', '/dopame/api/pads/:padId/chat', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    const padId = req.params.padId
    const {chatHead} = await api.getChatHead(padId)
    if (req.query.before !== undefined) {
      const before = Number(req.query.before)
      const limit = Number(req.query.limit ?? 20)
      if (!Number.isSafeInteger(before) || before < 0 ||
          !Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('Invalid chat history range')
      const end = Math.min(chatHead, before - 1)
      const start = Math.max(0, end - limit + 1)
      const messages = await readMessages(padId, start - 1, end)
      res.json({head: chatHead, before: start, messages})
      return
    }
    const after = Number(req.query.after ?? -1)
    if (!Number.isSafeInteger(after) || after < -1) throw new Error('Invalid chat cursor')
    const messages = await readMessages(padId, after, chatHead)
    res.json({head: chatHead, messages})
  })

  route(app, 'post', '/dopame/api/pads/:padId/chat', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    await rejectReadOnly(req.params.padId, req.body)
    const {text, sessionId} = req.body || {}
    if (typeof text !== 'string' || !text.trim() || text.length > 4000) throw new Error('聊天消息需要为 1–4000 个字符')
    if (sessionId != null && (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,96}$/.test(sessionId))) {
      throw new Error('Invalid chat session')
    }
    const authorId = await authorFor(req.body)
    const padId = req.params.padId
    await writePad(padId, async () => {
      if (!await pads.doesPadExist(padId)) throw new Error('Pad does not exist')
      const message = new ChatMessage(text.trim(), authorId, Date.now())
      if (sessionId) message.customMetadata = {dopameChatSession: sessionId}
      await sendChatMessageToPadClients(message, padId)
    })
    padUpdates.notify(padId)
    res.status(201).json({ok: true})
  })

  route(app, 'get', '/dopame/api/pads/:padId/export/:format', async (req, res) => {
    const {padId, format} = req.params
    if (!validPadId(padId)) throw new Error('Invalid pad name')
    if (!await pads.doesPadExist(padId)) throw new Error('Pad does not exist')
    const readOnlyId = req.query.readOnlyId
    if (readOnlyId !== undefined &&
      (typeof readOnlyId !== 'string' || !readOnlyManager.isReadOnlyId(readOnlyId) ||
        (await resolvePadContext(readOnlyId)).padId !== padId)) {
      throw new Error('Invalid read-only link')
    }
    const name = readOnlyId || padId
    const requestedRevision = req.query.revision
    let revision
    if (requestedRevision !== undefined) {
      if (typeof requestedRevision !== 'string' || !/^\d+$/.test(requestedRevision)) throw new Error('Invalid revision number')
      revision = Number(requestedRevision)
      const pad = await pads.getPad(padId)
      if (!Number.isSafeInteger(revision) || revision > pad.getHeadRevisionNumber()) throw new Error('Revision does not exist')
    }
    if (format === 'html') {
      const html = await exportHtml.getPadHTMLDocument(padId, revision, readOnlyId)
      res.type('html').set('Content-Disposition', `attachment; filename="${name}.html"`).send(html)
      return
    }
    if (format === 'text') {
      const text = await exportTxt.getPadTXTDocument(padId, revision)
      res.type('text/plain').set('Content-Disposition', `attachment; filename="${name}.txt"`).send(text)
      return
    }
    if (format === 'etherpad') {
      const archive = await writePad(padId, async () => {
        const records = await getPadRaw(padId, readOnlyId, revision)
        const root = records[`pad:${name}`]
        // The raw exporter enumerates revision authors. Include chat-only authors for imports on another device.
        const chatAuthors = new Set()
        for (let index = 0; index <= root.chatHead; index++) {
          const authorId = records[`pad:${name}:chat:${index}`]?.authorId
          if (authorId && !records[`globalAuthor:${authorId}`]) chatAuthors.add(authorId)
        }
        await Promise.all([...chatAuthors].map(async (authorId) => {
          const author = await authors.getAuthor(authorId)
          if (author) records[`globalAuthor:${authorId}`] = {...author, padIDs: name}
        }))
        if (revision != null) {
          records[`pad:${name}`] = {
            ...root,
            savedRevisions: (root.savedRevisions || []).filter(({revNum}) => revNum <= revision),
          }
        }
        return JSON.stringify(records)
      })
      res.type('application/x-etherpad').set('Content-Disposition', `attachment; filename="${name}.etherpad"`).send(archive)
      return
    }
    if (format === 'pdf' || format === 'docx') {
      await doExport({params: {rev: revision}}, res, padId, readOnlyId, format)
      return
    }
    throw new Error('Unsupported export format')
  })
}
