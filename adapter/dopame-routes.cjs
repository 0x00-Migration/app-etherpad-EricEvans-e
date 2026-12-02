'use strict'

const {createRequire} = require('node:module')
const path = require('node:path')
const fs = require('node:fs')
const makePatch = require('./changeset.cjs')
const createPadUpdateSignal = require('./pad-update-signal.cjs')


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
  const changeset = coreRequire('./static/js/Changeset.ts')
  const {Builder} = coreRequire('./static/js/Builder.ts')
  const {default: AttributeMap} = coreRequire('./static/js/AttributeMap.ts')
  const {collectPadHTML} = coreRequire('./node/utils/ImportHtml.ts')
  const {updatePadClients} = coreRequire('./node/handler/PadMessageHandler.ts')
  const writes = new Map()
  const padUpdates = createPadUpdateSignal()

  function writePad(padId, operation) {
    const current = (writes.get(padId) || Promise.resolve()).then(operation)
    const settled = current.catch(() => {})
    writes.set(padId, settled)
    settled.then(() => { if (writes.get(padId) === settled) writes.delete(padId) })
    return current
  }

  async function snapshot(padId) {
    const {revisions: head} = await api.getRevisionsCount(padId)
    const {html} = await api.getHTML(padId, head)
    return {padId, html: bodyFragment(html), revisionCount: head + 1}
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
    const result = await api.getChatHistory(padId, start, head)
    return (result.messages || []).map((message, index) => ({
      ...message,
      index: start + index,
      userName: message.displayName || message.userName,
    }))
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

  const authorFor = async (body) => {
    const mapper = body?.mapper
    if (typeof mapper !== 'string' || mapper.length < 8 || mapper.length > 160) {
      throw new Error('A valid author mapper is required')
    }
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 128) : ''
    const author = await api.createAuthorIfNotExistsFor(mapper, name || 'Dopame User')
    return author.authorID
  }

  app.use(express.json({limit: '2mb'}))
  const uiRoot = process.env.DOPAME_APP_WEB
  const homeHtml = fs.readFileSync(path.join(uiRoot, 'index.html'), 'utf8')
  const appScript = fs.readFileSync(path.join(uiRoot, 'app.js'), 'utf8')
  const appStyle = fs.readFileSync(path.join(uiRoot, 'app.css'), 'utf8')
  app.get(['/', '/app/etherpad/'], (_req, res) => res.type('html').send(homeHtml))
  app.get('/app.js', (_req, res) => res.type('application/javascript').send(appScript))
  app.get('/app.css', (_req, res) => res.type('text/css').send(appStyle))

  route(app, 'post', '/dopame/api/pads', async (req, res) => {
    const padId = req.body?.padId
    if (!validPadId(padId)) throw new Error('Pad 名称仅支持 1–64 位字母、数字、下划线和连字符')
    const authorId = await authorFor(req.body)
    const created = await writePad(padId, async () => {
      if (await pads.doesPadExist(padId)) return false
      await api.createPad(padId, '', authorId)
      return true
    })
    res.status(created ? 201 : 200).json(await snapshot(padId))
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
      const {html} = await api.getHTML(padId, String(current.revision))
      update.html = bodyFragment(html)
    }
    res.json(update)
  })

  route(app, 'put', '/dopame/api/pads/:padId', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    if (typeof req.body?.html !== 'string' || req.body.html.length > 1_000_000) throw new Error('Pad HTML is missing or too large')
    const authorId = await authorFor(req.body)
    const padId = req.params.padId
    const baseRevision = req.body.baseRevision
    if (!Number.isSafeInteger(baseRevision) || baseRevision < 0) throw new Error('Invalid base revision')

    const result = await writePad(padId, async () => {
      if (!await pads.doesPadExist(padId)) throw new Error('Pad does not exist')
      const pad = await pads.getPad(padId)
      const head = pad.getHeadRevisionNumber()
      if (baseRevision > head) throw new Error('Invalid base revision')
      const base = await pad.getInternalRevisionAText(baseRevision)
      const next = await collectPadHTML(pad, req.body.html, authorId)
      let edit = makePatch({base, next, pool: pad.pool, changeset, AttributeMap, Builder})
      for (let rev = baseRevision + 1; rev <= head; rev++) {
        edit = changeset.follow(await pad.getRevisionChangeset(rev), edit, false, pad.pool)
      }
      await pad.appendRevision(changeset.checkRep(edit), authorId)
      await updatePadClients(pad)
      return snapshot(padId)
    })
    padUpdates.notify(padId)
    res.json(result)
  })

  route(app, 'get', '/dopame/api/pads/:padId/revisions/:revision', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    const revision = Number(req.params.revision)
    if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('Invalid revision number')
    const [html, text] = await Promise.all([
      api.getHTML(req.params.padId, String(revision)),
      api.getText(req.params.padId, String(revision)),
    ])
    res.json({revision, html: bodyFragment(html.html), text: text.text})
  })

  route(app, 'post', '/dopame/api/pads/:padId/restore', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    const revision = Number(req.body?.revision)
    if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('Invalid revision number')
    const authorId = await authorFor(req.body)
    await writePad(req.params.padId, () => api.restoreRevision(req.params.padId, revision, authorId))
    padUpdates.notify(req.params.padId)
    res.json({ok: true})
  })

  route(app, 'get', '/dopame/api/pads/:padId/chat', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    const {chatHead} = await api.getChatHead(req.params.padId)
    const after = Number(req.query.after ?? -1)
    if (!Number.isSafeInteger(after) || after < -1) throw new Error('Invalid chat cursor')
    const messages = await readMessages(req.params.padId, after, chatHead)
    res.json({head: chatHead, messages})
  })

  route(app, 'post', '/dopame/api/pads/:padId/chat', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    const text = req.body?.text
    if (typeof text !== 'string' || !text.trim() || text.length > 4000) throw new Error('聊天消息需要为 1–4000 个字符')
    const authorId = await authorFor(req.body)
    await writePad(req.params.padId, () => api.appendChatMessage(req.params.padId, text.trim(), authorId, Date.now()))
    padUpdates.notify(req.params.padId)
    res.status(201).json({ok: true})
  })

  route(app, 'get', '/dopame/api/pads/:padId/export/:format', async (req, res) => {
    if (!validPadId(req.params.padId)) throw new Error('Invalid pad name')
    if (req.params.format === 'html') {
      const result = await api.getHTML(req.params.padId)
      res.type('html').set('Content-Disposition', `attachment; filename="${req.params.padId}.html"`).send(result.html)
      return
    }
    if (req.params.format === 'text') {
      const result = await api.getText(req.params.padId)
      res.type('text/plain').set('Content-Disposition', `attachment; filename="${req.params.padId}.txt"`).send(result.text)
      return
    }
    throw new Error('Export format must be html or text')
  })
}
