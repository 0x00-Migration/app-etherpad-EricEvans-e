const $ = (selector) => document.querySelector(selector)
const homePanel = $('#home-panel')
const editorPanel = $('#editor-panel')
const createForm = $('#create-form')
const padNameInput = $('#pad-name')
const homeError = $('#home-error')
const editor = $('#editor')
const padTitle = $('#pad-title')
const syncStatus = $('#sync-status')
const historyPanel = $('#history-panel')
const revisionSlider = $('#revision-slider')
const revisionLabel = $('#revision-label')
const revisionPreview = $('#revision-preview')
const restoreButton = $('#restore-revision')
const chatList = $('#chat-messages')
const chatInput = $('#chat-message')
const chatError = $('#chat-error')
const exportPanel = $('#export-panel')
const exportPreview = $('#export-preview')
const exportTitle = $('#export-title')
const downloadButton = $('#download-export')
const exportStatus = $('#export-status')

const state = {
  padId: null,
  authorName: 'Dopame 用户',
  baseRevision: 0,
  observedRevision: 0,
  pendingRemote: null,
  revisionCount: 0,
  dirty: false,
  saving: false,
  composing: false,
  timer: null,
  updatesController: null,
  chatHead: -1,
  export: null,
  historyRevision: null,
  historyRequest: 0,
}
const authorMapper = (() => {
  const key = 'etherpad.author-mapper'
  let value = localStorage.getItem(key)
  if (!value) {
    value = `dopame-${Date.now()}-${Math.random().toString(36).slice(2)}`
    localStorage.setItem(key, value)
  }
  return value
})()

async function request(path, options = {}) {
  const response = await fetch(path, {headers: {'Content-Type': 'application/json', ...(options.headers || {})}, ...options})
  const type = response.headers.get('content-type') || ''
  if (!response.ok) throw new Error((type.includes('json') ? (await response.json()).error : await response.text()) || `HTTP ${response.status}`)
  if (response.status === 204) return null
  return type.includes('json') ? response.json() : response.text()
}

const padUrl = (suffix = '') => `/dopame/api/pads/${encodeURIComponent(state.padId)}${suffix}`
const identity = () => ({mapper: authorMapper, name: state.authorName})
const debounceSave = () => {
  state.dirty = true
  syncStatus.textContent = '本地更改尚未同步…'
  syncStatus.dataset.state = 'pending'
  clearTimeout(state.timer)
  state.timer = setTimeout(savePad, 180)
}

async function savePad() {
  if (!state.padId || state.saving || state.composing || !state.dirty) return
  const html = editor.innerHTML
  state.saving = true
  try {
    const result = await request(padUrl(), {method: 'PUT', body: JSON.stringify({html, baseRevision: state.baseRevision, ...identity()})})
    state.dirty = editor.innerHTML !== html
    state.baseRevision = result.revisionCount - 1
    state.observedRevision = Math.max(state.observedRevision, state.baseRevision)
    if (!state.dirty && result.html !== html) {
      // Normalize the confirmed revision before the next edit. Keep the caret
      // at the same text offset where the platform supplied one.
      replaceEditor(result.html)
    }
    if (state.pendingRemote && state.pendingRemote.revision <= state.baseRevision) {
      state.pendingRemote = null
    } else if (!state.dirty && state.pendingRemote) {
      replaceEditor(state.pendingRemote.html)
      state.baseRevision = state.pendingRemote.revision
      state.pendingRemote = null
    }
    syncStatus.textContent = state.dirty ? '还有更改等待同步…' : '已同步 · 实时协作已开启'
    syncStatus.dataset.state = state.dirty ? 'pending' : 'ready'
    updateRevisionSlider(result.revisionCount)
  } catch (error) {
    syncStatus.textContent = `同步失败：${error.message}`
    syncStatus.dataset.state = 'error'
  } finally {
    state.saving = false
    if (state.dirty && !state.composing) state.timer = setTimeout(savePad, 700)
  }
}

function updateRevisionSlider(count) {
  state.revisionCount = count
  revisionSlider.max = String(Math.max(0, count - 1))
  if (!historyPanel.hidden && state.historyRevision == null) revisionSlider.value = String(Math.max(0, count - 1))
  revisionLabel.textContent = count > 0 ? `共 ${count} 个版本 · 当前 ${Number(revisionSlider.value) + 1}` : '暂无历史版本'
  restoreButton.disabled = count < 1 || state.historyRevision == null
}

function appendChatMessages(messages) {
  for (const message of messages) {
    if (message.index <= state.chatHead) continue
    const item = document.createElement('li')
    const author = document.createElement('strong')
    author.textContent = `${message.userName || '协作者'}：`
    item.append(author, document.createTextNode(message.text))
    chatList.append(item)
    state.chatHead = Math.max(state.chatHead, message.index ?? state.chatHead + 1)
  }
}

async function refreshChat() {
  const padId = state.padId
  if (!padId) return
  try {
    const result = await request(padUrl(`/chat?after=${state.chatHead}`))
    if (padId !== state.padId) return
    appendChatMessages(result.messages)
  } catch (error) {
    chatError.textContent = error.message
  }
}

async function refreshPad(padId, controller) {
  const {signal} = controller
  while (state.padId === padId && !signal.aborted) {
    try {
      const update = await request(padUrl(`/updates?revision=${state.observedRevision}&chatAfter=${state.chatHead}`), {signal})
      if (state.padId !== padId) return
      if (!update) continue

      const revision = update.revisionCount - 1
      state.observedRevision = Math.max(state.observedRevision, revision)
      updateRevisionSlider(update.revisionCount)
      if (update.html !== undefined && revision > state.baseRevision && !state.dirty && !state.saving && !state.composing) {
        replaceEditor(update.html)
        state.baseRevision = revision
        state.pendingRemote = null
        syncStatus.textContent = '收到其他窗口的更新 · 已同步'
        syncStatus.dataset.state = 'ready'
      } else if (update.html !== undefined && revision > state.baseRevision) {
        if (!state.pendingRemote || revision > state.pendingRemote.revision) {
          state.pendingRemote = {revision, html: update.html}
        }
      }
      appendChatMessages(update.messages)
    } catch (error) {
      if (signal.aborted || state.padId !== padId) return
      syncStatus.textContent = `连接中断：${error.message}`
      syncStatus.dataset.state = 'error'
      await new Promise((resolve) => setTimeout(resolve, 700))
    }
  }
}

async function openPad(padId) {
  const name = String(padId || '').trim()
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(name)) throw new Error('Pad 名称仅支持 1–64 位字母、数字、下划线和连字符。')
  if (state.padId === name) return
  await finishSaving()
  const pad = await request(`/dopame/api/pads/${encodeURIComponent(name)}`)
  state.updatesController?.abort()
  state.padId = name
  state.authorName = localStorage.getItem('etherpad.author-name') || 'Dopame 用户'
  state.revisionCount = pad.revisionCount
  state.baseRevision = pad.revisionCount - 1
  state.observedRevision = state.baseRevision
  state.pendingRemote = null
  state.chatHead = -1
  chatList.replaceChildren()
  state.dirty = false
  editor.innerHTML = pad.html
  padTitle.textContent = name
  homePanel.hidden = true
  editorPanel.hidden = false
  historyPanel.hidden = true
  exportPanel.hidden = true
  syncStatus.textContent = '已连接 · 实时协作已开启'
  syncStatus.dataset.state = 'ready'
  updateRevisionSlider(pad.revisionCount)
  const controller = new AbortController()
  state.updatesController = controller
  void refreshPad(name, controller)
  rememberPad(name)
  setWindowTitle(`${name} · Etherpad`)
  void refreshChat()
  history.replaceState(null, '', `/#pad=${encodeURIComponent(name)}`)
}

// On first launch the bundled dependency archive is expanded into app data.
async function waitForBackend() {
  const submit = createForm.querySelector('button[type="submit"]')
  submit.disabled = true
  homeError.textContent = '正在启动 Etherpad…'
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    try {
      await request('/health')
      homeError.textContent = ''
      submit.disabled = false
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 600))
    }
  }
  homeError.textContent = '连接 Etherpad 超时，请重新打开应用。'
}

void waitForBackend()

createForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  homeError.textContent = ''
  const padId = padNameInput.value.trim() || `pad-${Date.now().toString(36)}`
  try {
    await request('/dopame/api/pads', {method: 'POST', body: JSON.stringify({padId, ...identity()})})
    await openPad(padId)
  } catch (error) {
    homeError.textContent = error.message
  }
})

async function finishSaving() {
  while (state.saving) await new Promise((resolve) => setTimeout(resolve, 30))
  if (!state.dirty) return
  clearTimeout(state.timer)
  await savePad()
  if (state.dirty) throw new Error('还有更改尚未保存，请检查连接。')
}

$('#new-pad').addEventListener('click', async () => {
  try { await finishSaving() }
  catch (error) { syncStatus.textContent = error.message; return }
  state.updatesController?.abort()
  state.updatesController = null
  state.padId = null
  state.historyRequest++
  state.export = null
  setWindowTitle('Etherpad')
  editorPanel.hidden = true
  homePanel.hidden = false
  renderRecentPads()
  history.replaceState(null, '', '/')
})

editor.addEventListener('input', debounceSave)
editor.addEventListener('compositionstart', () => { state.composing = true })
editor.addEventListener('compositionend', () => {
  state.composing = false
  debounceSave()
})
// Dopame exposes execCommand(), but the current runtime returns false for these commands.
// Apply the formatting to the editable DOM with the standard selection and range APIs.
let editorSelection
function rememberSelection() {
  const selection = getSelection()
  if (selection.rangeCount === 0) return
  const range = selection.getRangeAt(0)
  if (editor.contains(range.startContainer) && editor.contains(range.endContainer)) {
    editorSelection = range.cloneRange()
  }
}

function selectRange(range) {
  const selection = getSelection()
  selection.removeAllRanges()
  selection.addRange(range)
  editorSelection = range.cloneRange()
}

function replaceEditor(html) {
  const selection = getSelection()
  let offsets
  if (document.activeElement === editor && selection.rangeCount > 0) {
    const selected = selection.getRangeAt(0)
    if (editor.contains(selected.startContainer) && editor.contains(selected.endContainer)) {
      const beforeStart = document.createRange()
      beforeStart.selectNodeContents(editor)
      beforeStart.setEnd(selected.startContainer, selected.startOffset)
      const beforeEnd = document.createRange()
      beforeEnd.selectNodeContents(editor)
      beforeEnd.setEnd(selected.endContainer, selected.endOffset)
      offsets = {start: beforeStart.toString().length, end: beforeEnd.toString().length}
    }
  }
  editor.innerHTML = html
  if (!offsets) return

  function positionAt(textOffset) {
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
    let node
    while ((node = walker.nextNode())) {
      if (textOffset <= node.length) return {node, offset: textOffset}
      textOffset -= node.length
    }
    return {node: editor, offset: editor.childNodes.length}
  }

  const start = positionAt(offsets.start)
  const end = positionAt(offsets.end)
  const range = document.createRange()
  range.setStart(start.node, start.offset)
  range.setEnd(end.node, end.offset)
  selectRange(range)
}

function ensureEditorCaret() {
  const selection = getSelection()
  if (selection.anchorNode && editor.contains(selection.anchorNode)) return
  const range = document.createRange()
  range.selectNodeContents(editor)
  range.collapse(false)
  selectRange(range)
}

editor.addEventListener('focus', ensureEditorCaret)
editor.addEventListener('click', ensureEditorCaret)

function applyFormat(command) {
  rememberSelection()
  const range = editorSelection
  if (!range || !editor.contains(range.commonAncestorContainer)) {
    editor.focus()
    return
  }
  editor.focus()
  if (command === 'bold' || command === 'italic') {
    if (range.collapsed) return
    const mark = document.createElement(command === 'bold' ? 'strong' : 'em')
    mark.append(range.extractContents())
    range.insertNode(mark)
    range.selectNodeContents(mark)
    selectRange(range)
  } else {
    const tag = command === 'insertOrderedList' ? 'ol' : 'ul'
    const list = document.createElement(tag)
    if (range.collapsed) {
      const node = range.startContainer
      const block = (node.nodeType === 1 ? node : node.parentElement)?.closest('div, p, li')
      if (block && block !== editor && editor.contains(block)) range.selectNodeContents(block)
      else if (editor.childNodes.length && editor.childElementCount === 0) range.selectNodeContents(editor)
    }
    const contents = range.extractContents()
    const item = document.createElement('li')
    item.append(contents.hasChildNodes() ? contents : document.createElement('br'))
    list.append(item)
    range.insertNode(list)
    range.selectNodeContents(item)
    range.collapse(false)
    selectRange(range)
  }
  debounceSave()
}

document.addEventListener('selectionchange', rememberSelection)
for (const button of document.querySelectorAll('[data-command]')) {
  button.addEventListener('pointerdown', (event) => {
    rememberSelection()
    event.preventDefault()
  })
  button.addEventListener('click', () => applyFormat(button.dataset.command))
}

$('#open-history').addEventListener('click', async () => {
  try { await finishSaving() }
  catch (error) { showPadError(error); return }
  historyPanel.hidden = false
  exportPanel.hidden = true
  state.historyRevision = null
  const max = Math.max(0, state.revisionCount - 1)
  revisionSlider.min = '0'; revisionSlider.max = String(max); revisionSlider.value = String(max)
  await loadRevision(max)
})
$('#close-history').addEventListener('click', () => { historyPanel.hidden = true; state.historyRevision = null })
revisionSlider.addEventListener('input', () => { void loadRevision(Number(revisionSlider.value)) })

async function loadRevision(revision) {
  const requestId = ++state.historyRequest
  state.historyRevision = revision
  restoreButton.disabled = false
  revisionLabel.textContent = `正在加载第 ${revision + 1} 个版本…`
  try {
    const value = await request(padUrl(`/revisions/${revision}`))
    if (requestId !== state.historyRequest) return
    revisionPreview.innerHTML = value.html
    revisionLabel.textContent = `第 ${revision + 1} 个版本 / 共 ${state.revisionCount}`
  } catch (error) {
    revisionLabel.textContent = `读取历史版本失败：${error.message}`
  }
}

restoreButton.addEventListener('click', async () => {
  if (state.historyRevision == null) return
  try {
    await finishSaving()
    await request(padUrl('/restore'), {method: 'POST', body: JSON.stringify({revision: state.historyRevision, ...identity()})})
    historyPanel.hidden = true
    state.historyRevision = null
    await refreshPad()
  } catch (error) {
    revisionLabel.textContent = `恢复失败：${error.message}`
  }
})

async function showExport(format) {
  await finishSaving()
  const response = await request(padUrl(`/export/${format}`))
  state.export = {format, content: response}
  exportTitle.textContent = format === 'html' ? 'HTML 导出预览' : '纯文本导出预览'
  exportPreview.textContent = response
  exportStatus.textContent = ''
  exportPanel.hidden = false
  historyPanel.hidden = true
}
for (const [format, selector] of [['html', '#export-html'], ['text', '#export-text']]) {
  $(selector).addEventListener('click', () => {
    showExport(format).catch((error) => { syncStatus.textContent = `导出失败：${error.message}` })
  })
}
$('#close-export').addEventListener('click', () => { exportPanel.hidden = true; state.export = null })
downloadButton.addEventListener('click', async () => {
  if (!state.export) return
  const {format, content} = state.export
  const extension = format === 'html' ? '.html' : '.txt'
  try {
    const file = await showSaveFilePicker({suggestedName: `${state.padId}${extension}`})
    const stream = await file.createWritable()
    await stream.write(content)
    await stream.close()
    exportStatus.textContent = `已保存 ${file.name}`
  } catch (error) {
    if (error.name !== 'AbortError') exportStatus.textContent = `导出失败：${error.message}`
  }
})

$('#chat-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  chatError.textContent = ''
  const text = chatInput.value.trim()
  if (!text) return
  try {
    await request(padUrl('/chat'), {method: 'POST', body: JSON.stringify({text, ...identity()})})
    chatInput.value = ''
    await refreshChat()
  } catch (error) {
    chatError.textContent = error.message
  }
})

$('#open-second-window').addEventListener('click', async () => {
  try {
    const {open} = await import('acde:open')
    await open('etherpad', {kind: 'open-pad', padId: state.padId}, {newWindow: true})
  } catch (error) {
    syncStatus.textContent = '请在 Dopame OS 桌面打开第二个窗口。'
    console.warn('Could not open another Etherpad window:', error.message)
  }
})



function recentPads() {
  try {
    const saved = JSON.parse(localStorage.getItem('etherpad.recent') || '[]')
    return Array.isArray(saved) ? saved.filter((name) => typeof name === 'string') : []
  } catch {
    return []
  }
}

function rememberPad(padId) {
  const previous = recentPads().filter((name) => name !== padId)
  localStorage.setItem('etherpad.recent', JSON.stringify([padId, ...previous].slice(0, 8)))
}

function renderRecentPads() {
  const list = $('#recent-list')
  list.replaceChildren()
  for (const padId of recentPads()) {
    const item = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = padId
    button.addEventListener('click', () => openPad(padId).catch(showPadError))
    item.append(button)
    list.append(item)
  }
  $('#recent-pads').hidden = list.childElementCount === 0
}

function showPadError(error) {
  if (homePanel.hidden) syncStatus.textContent = error.message
  else homeError.textContent = error.message
}

let windowApi
function setWindowTitle(title) {
  document.title = title
  windowApi?.setTitle(title)
}

import('acde:window').then(({window: self}) => {
  windowApi = self
  self.on('request', (request) => {
    if (request?.kind === 'open-pad' && typeof request.padId === 'string') openPad(request.padId).catch(showPadError)
  })
  self.on('beforeclose', async () => {
    try { await finishSaving() }
    catch (error) { showPadError(error); return false }
    state.updatesController?.abort()
    state.updatesController = null
    return true
  })
}).catch((error) => console.error('Dopame window request bridge unavailable', error))

renderRecentPads()
const initialPad = new URLSearchParams(location.hash.slice(1)).get('pad')
if (initialPad) openPad(initialPad).catch(showPadError)
