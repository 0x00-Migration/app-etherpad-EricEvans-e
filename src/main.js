const $ = (selector) => document.querySelector(selector)
const initialAppStyles = document.getElementsByClassName('etherpad-app-styles')[0]
if (initialAppStyles) {
  const appCss = initialAppStyles.textContent || ''
  initialAppStyles.remove()
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const runtimeAppStyles = document.createElement('style')
    runtimeAppStyles.className = 'etherpad-app-styles-runtime'
    runtimeAppStyles.textContent = appCss
    document.head.append(runtimeAppStyles)
  }))
}
const homePanel = $('#home-panel')
const editorPanel = $('#editor-panel')
const createForm = $('#create-form')
const padNameInput = $('#pad-name')
const homeError = $('#home-error')
const editor = $('#editor')
const padTitle = $('#pad-title')
const syncStatus = $('#sync-status')
const lineNumbers = $('#line-numbers')
const chatPanel = $('#chat-panel')
const chatToggle = $('#chat-toggle')
const chatCount = $('#chat-count')
const historyPanel = $('#history-panel')
const timesliderSettings = $('#timeslider-settings')
const revisionSlider = $('#revision-slider')
const revisionLabel = $('#revision-label')
const revisionPreview = $('#revision-preview')
const chatList = $('#chat-messages')
const chatLoadOlder = $('#chat-load-older')
const chatInput = $('#chat-message')
const chatSubmit = $('#chat-form button[type="submit"]')
const chatError = $('#chat-error')
const exportPanel = $('#export-panel')
const exportActions = $('#export-actions')
const exportPreview = $('#export-preview')
const exportTitle = $('#export-title')
const downloadButton = $('#download-export')
const exportStatus = $('#export-status')
const startRedaction = $('#start-redaction')
const redactionForm = $('#export-redaction')
const redactionEmails = $('#redact-emails')
const redactionMobiles = $('#redact-mobiles')
const redactionTerms = $('#redact-terms')
const importFile = $('#import-file')
const importFileButton = $('#import-file-button')
const docxMimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const settingsPanel = $('#settings-panel')
const sharePanel = $('#share-panel')
const shareReadOnly = $('#share-readonly')
const shareLink = $('#share-link')
const shareEmbed = $('#share-embed')
const usersPanel = $('#users-panel')
const appError = $('#app-error')
const desktopOrigin = 'http://acde.local'

function parseServerOrigin(value) {
  try {
    const url = new URL(value)
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) return url.origin
  } catch { /* An empty or malformed address selects the local backend. */ }
  return null
}

const remoteServer = location.origin === desktopOrigin
  ? parseServerOrigin(new URLSearchParams(location.search).get('server')) : null
const sharedServer = remoteServer || (document.documentElement.dataset.sharedEtherpad ? location.origin : null)
const scopedStorageKey = (key) => sharedServer ? `${key}:${sharedServer}` : key
const editKeyPattern = /^[a-f0-9]{64}$/
const sharedEditKey = (padId) => localStorage.getItem(scopedStorageKey(`etherpad.share-edit.${padId}`))
function rememberSharedEditKey(padId, key) {
  if (sharedServer && typeof key === 'string' && editKeyPattern.test(key)) {
    localStorage.setItem(scopedStorageKey(`etherpad.share-edit.${padId}`), key)
  }
}

const sharedAuthorSession = (() => {
  if (!sharedServer) return null
  const key = scopedStorageKey('etherpad.share-author')
  const stored = localStorage.getItem(key)
  if (stored && editKeyPattern.test(stored)) return stored
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const session = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  localStorage.setItem(key, session)
  return session
})()

function desktopPadPath(path) {
  if (!remoteServer) return path
  const url = new URL(path, location.origin)
  const route = new URLSearchParams(url.hash.slice(1))
  const readOnlyId = /^\/read-only\/([^/]+)$/.exec(url.pathname)?.[1]
  if (readOnlyId) {
    route.set('pad', state.padId)
    route.set('readonly', readOnlyId)
  }
  const query = new URLSearchParams({server: remoteServer})
  const hash = route.toString()
  return `/?${query}${hash ? `#${hash}` : ''}`
}

if (sharedServer) {
  $('#shared-server-status').hidden = false
  $('#shared-server-address').textContent = sharedServer
  $('#return-local').classList.toggle('is-hidden', !remoteServer)
  $('#return-local').addEventListener('click', () => { location.href = '/' })
}

const reducedMotionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)')
const applyReducedMotionPreference = () => document.documentElement.classList.toggle('reduce-motion', !!reducedMotionPreference?.matches)
applyReducedMotionPreference()
reducedMotionPreference?.addEventListener?.('change', applyReducedMotionPreference)

const closingPanels = new WeakMap()

function setHidden(element, hidden) {
  closingPanels.get(element)?.abort()
  closingPanels.delete(element)
  if (hidden) element.classList.add('is-hidden')
  if (element.classList.contains('panel-closing')) {
    element.classList.remove('panel-closing')
    element.removeAttribute('aria-hidden')
    element.removeAttribute('inert')
  }
  if (element.hidden !== hidden) element.hidden = hidden
  if (!hidden) element.classList.remove('is-hidden')
  if (hidden && element === exportPanel) {
    resetExportRedaction()
    state.export = null
  }
}

function dismissPanel(panel, trigger) {
  if (panel.hidden || panel.classList.contains('panel-closing')) return
  trigger?.focus()
  if (reducedMotionPreference?.matches || (state.chatAndUsersPinned && panel === usersPanel)) {
    setHidden(panel, true)
    return
  }
  const controller = new AbortController()
  closingPanels.set(panel, controller)
  const finish = () => setHidden(panel, true)
  const timer = setTimeout(finish, 360)
  controller.signal.addEventListener('abort', () => clearTimeout(timer), {once: true})
  panel.addEventListener('animationend', (event) => {
    if (event.target === panel && event.animationName === 'panel-exit') finish()
  }, {signal: controller.signal})
  panel.setAttribute('aria-hidden', 'true')
  panel.setAttribute('inert', '')
  panel.classList.add('panel-closing')
}

for (const element of document.querySelectorAll('.is-hidden')) element.hidden = true

function updateCheckboxClass(input) {
  input.classList.toggle('is-checked', input.checked)
}

for (const input of document.querySelectorAll('input')) {
  if (input.type !== 'checkbox') continue
  updateCheckboxClass(input)
  input.addEventListener('change', () => updateCheckboxClass(input))
}

const state = {
  padId: null,
  readOnlyId: null,
  shareReadOnlyId: null,
  deletionToken: null,
  canDeleteWithToken: false,
  canEditPadSettings: false,
  padWideSettingsEnabled: false,
  padSettings: null,
  activeAuthorVariables: new Set(),
  timesliderRevisions: [],
  authorName: 'Dopame 用户',
  baseRevision: 0,
  observedRevision: 0,
  pendingRemote: null,
  revisionCount: 0,
  dirty: false,
  saving: false,
  serverEdit: null,
  composing: false,
  inputBefore: null,
  undoStack: [],
  redoStack: [],
  pendingUndoEntries: new Map(),
  pendingSave: null,
  saveDraft: null,
  undoEditGroup: null,
  remoteEditGeneration: 0,
  undoGroupAt: 0,
  undoGroupKind: '',
  timer: null,
  timesliderPlayback: null,
  updatesController: null,
  presenceTimer: null,
  chatHead: -1,
  chatBefore: 0,
  chatUnread: 0,
  chatOpen: false,
  usersOpen: false,
  chatAndUsersPinned: false,
  export: null,
  historyRevision: null,
  historyRequest: 0,
  historyText: null,
  displayedRevision: null,
  emptyEditorPlaceholder: false,
}
const authorMapper = (() => {
  const key = scopedStorageKey('etherpad.author-mapper')
  let value = localStorage.getItem(key)
  if (!value) {
    value = `dopame-${Date.now()}-${Math.random().toString(36).slice(2)}`
    localStorage.setItem(key, value)
  }
  return value
})()
const presenceSessionId = `window-${Date.now()}-${Math.random().toString(36).slice(2)}`
let saveSequence = 0
async function request(path, {binary = false, headers = {}, accessReadOnlyId, accessEditKey, ...options} = {}) {
  const requestHeaders = {'Content-Type': 'application/json', ...headers}
  if (sharedServer && path.startsWith('/dopame/api/')) {
    requestHeaders['X-Etherpad-Session'] = sharedAuthorSession
    const padId = /^\/dopame\/api\/pads\/([A-Za-z0-9_-]+)(?:\/|\?|$)/.exec(path)?.[1]
    if (padId) {
      const readOnlyId = accessReadOnlyId === undefined ? (state.padId === padId ? state.readOnlyId : null) : accessReadOnlyId
      const editKey = accessEditKey || sharedEditKey(padId)
      if (readOnlyId) requestHeaders['X-Etherpad-Read-Only'] = readOnlyId
      else if (editKey) requestHeaders['X-Etherpad-Edit-Key'] = editKey
    }
  }
  const response = await fetch(remoteServer ? new URL(path, remoteServer).href : path, {...options, headers: requestHeaders})
  const type = response.headers.get('content-type') || ''
  if (!response.ok) {
    const message = type.includes('json') ? (await response.json()).error : await response.text()
    const error = new Error(message || `HTTP ${response.status}`)
    error.status = response.status
    throw error
  }
  if (response.status === 204) return null
  if (binary) return response.arrayBuffer()
  return type.includes('json') ? response.json() : response.text()
}

const padUrl = (suffix = '') => `/dopame/api/pads/${encodeURIComponent(state.padId)}${suffix}`
const identity = () => ({mapper: authorMapper, name: state.authorName, readOnlyId: state.readOnlyId || undefined})

const lineBlocks = new Set(['DIV', 'P', 'LI', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'])

function editorLineCount() {
  let lineBreaks = 0
  let hasText = false

  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const lines = node.data.split('\n')
      lineBreaks += lines.length - 1
      hasText = !!lines[lines.length - 1] || (lines.length === 1 && hasText)
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    if (node.tagName === 'BR') {
      lineBreaks++
      hasText = false
      return
    }
    const isBlock = lineBlocks.has(node.tagName)
    if (isBlock && hasText) {
      lineBreaks++
      hasText = false
    }
    const start = lineBreaks
    for (const child of node.childNodes) visit(child)
    if (isBlock && (hasText || start === lineBreaks)) {
      lineBreaks++
      hasText = false
    }
  }
  for (const node of editor.childNodes) visit(node)
  return Math.max(1, lineBreaks + Number(hasText))
}

function updateLineNumbers(lineCount = editorLineCount(), target = lineNumbers) {
  if (target.childElementCount === lineCount) return
  const numbers = document.createDocumentFragment()
  for (let line = 1; line <= lineCount; line++) {
    const item = document.createElement('li')
    item.textContent = String(line)
    numbers.append(item)
  }
  target.replaceChildren(numbers)
}

function authorAwareHtml({html, authorHtml}) {
  if (!authorHtml) return html
  const parsed = new DOMParser().parseFromString(`<body>${authorHtml}</body>`, 'text/html')
  const colors = new Map()
  for (const style of parsed.body.querySelectorAll('style')) {
    // Etherpad exports one background rule per author with a validated hex color.
    for (const [, authorClass, color] of style.textContent.matchAll(/\.(author[\w-]+)\s*\{background-color:\s*(#[\da-f]{3}(?:[\da-f]{3})?)\s*\}/gi)) {
      colors.set(authorClass, color)
    }
    style.remove()
  }
  for (const span of parsed.body.querySelectorAll('span')) {
    const authorClass = [...span.classList].find((name) => colors.has(name))
    if (authorClass) {
      span.classList.add('author-mark')
      const color = colors.get(authorClass)
      const hex = color.slice(1)
      const channels = hex.length === 3 ? [...hex].map((channel) => channel.repeat(2)) : hex.match(/../g)
      const faded = channels.map((channel) => Math.round((parseInt(channel, 16) + 255) / 2))
      span.style.setProperty('--author-color', color)
      span.style.setProperty('--author-display-color', `var(--${authorClass}, rgb(${faded.join(', ')}))`)
    }
  }
  return parsed.body.innerHTML
}

function showAppError(error) {
  setHidden(appError, false)
  appError.textContent = error?.message || String(error)
}

const userSettingsKey = 'etherpad.user-settings'
const defaultUserSettings = {
  showChat: true,
  alwaysShowChat: false,
  chatAndUsers: false,
  showAuthorColors: true,
  fadeInactiveAuthorColors: true,
  showLineNumbers: true,
  rtlIsTrue: false,
  darkMode: false,
  padFontFamily: '',
  lang: 'zh-CN',
}
const interfaceLanguages = [
  {id: 'zh-CN', label: '简体中文'},
  {id: 'en', label: 'English'},
]
for (const selector of ['#setting-language', '#pad-setting-language']) {
  const control = $(selector)
  for (const language of interfaceLanguages) {
    const option = document.createElement('option')
    option.value = language.id
    option.textContent = language.label
    control.append(option)
  }
}

function readUserSettings() {
  try { return {...defaultUserSettings, ...JSON.parse(localStorage.getItem(userSettingsKey) || '{}')} }
  catch { return {...defaultUserSettings} }
}

uiLanguage.initialize(readUserSettings().lang)

function applyViewSettings(options) {
  uiLanguage.use(options.lang)
  const chatWasOpen = !chatPanel.hidden
  const showChat = options.showChat !== false
  state.chatAndUsersPinned = showChat && !!options.chatAndUsers
  editor.dir = options.rtlIsTrue ? 'rtl' : 'ltr'
  editor.classList.toggle('is-rtl', !!options.rtlIsTrue)
  editor.style.fontFamily = options.padFontFamily || ''
  editor.classList.toggle('author-colors-off', options.showAuthorColors === false)
  editor.classList.toggle('fade-inactive-authors', options.fadeInactiveAuthorColors !== false)
  setHidden(lineNumbers, options.showLineNumbers === false)
  document.body.classList.toggle('dark-mode', !!options.darkMode)
  editorPanel.classList.toggle('chat-and-users', state.chatAndUsersPinned)
  if (!showChat) {
    setHidden(chatPanel, true)
    setHidden(chatToggle, true)
    state.chatOpen = false
  } else if (state.chatAndUsersPinned) {
    setHidden(chatPanel, false)
    setHidden(chatToggle, true)
    state.chatOpen = true
  } else {
    setHidden(chatToggle, false)
    state.chatOpen = !!options.alwaysShowChat
    setHidden(chatPanel, !state.chatOpen)
  }
  setHidden(usersPanel, !historyPanel.hidden || (!state.chatAndUsersPinned && !state.usersOpen))
  if (!historyPanel.hidden) {
    setHidden(chatPanel, true)
    setHidden(chatToggle, true)
  } else if (state.chatOpen) {
    state.chatUnread = 0
    if (!chatWasOpen) scrollChatToEnd()
  }
  updateChatToggle()
}

function effectiveViewSettings(options = state.padSettings, user = readUserSettings()) {
  if (options?.enforceSettings && !state.canEditPadSettings) {
    return {
      ...options.view,
      showChat: options.showChat,
      alwaysShowChat: options.alwaysShowChat,
      chatAndUsers: options.chatAndUsers,
      lang: options.lang,
    }
  }
  return {...(options?.view || {}), ...user}
}

function persistUserSetting(key, value) {
  const settings = readUserSettings()
  settings[key] = value
  localStorage.setItem(userSettingsKey, JSON.stringify(settings))
  applyViewSettings(effectiveViewSettings(state.padSettings, settings))
}

const padSettingsFields = {
  'pad-setting-show-chat': ['showChat', true],
  'pad-setting-sticky-chat': ['alwaysShowChat', false],
  'pad-setting-chat-users': ['chatAndUsers', false],
  'pad-setting-author-colors': ['showAuthorColors', true, 'view'],
  'pad-setting-fade-authors': ['fadeInactiveAuthorColors', true, 'view'],
  'pad-setting-line-numbers': ['showLineNumbers', true, 'view'],
  'pad-setting-rtl': ['rtlIsTrue', false, 'view'],
  'pad-setting-enforce': ['enforceSettings', false],
  'pad-setting-font': ['padFontFamily', '', 'view'],
  'pad-setting-language': ['lang', 'zh-CN'],
}
let padSettingsVersion = 0
let pendingPadSettings = null
let padSettingsSave = null

function fillSettingsForm(padSettings) {
  const user = readUserSettings()
  const userFields = {
    'setting-show-chat': ['showChat', true],
    'setting-sticky-chat': ['alwaysShowChat', false],
    'setting-chat-users': ['chatAndUsers', false],
    'setting-author-colors': ['showAuthorColors', true],
    'setting-fade-authors': ['fadeInactiveAuthorColors', true],
    'setting-line-numbers': ['showLineNumbers', true],
    'setting-rtl': ['rtlIsTrue', false],
    'setting-dark-mode': ['darkMode', false],
  }
  for (const [id, [key, defaultValue]] of Object.entries(userFields)) {
    const input = $(`#${id}`)
    input.checked = (user[key] ?? defaultValue) === true
    updateCheckboxClass(input)
  }
  $('#setting-font').value = user.padFontFamily || ''
  $('#setting-language').value = user.lang || 'zh-CN'

  for (const [id, [key, defaultValue, section]] of Object.entries(padSettingsFields)) {
    const input = $(`#${id}`)
    const source = section ? padSettings[section] : padSettings
    const value = source?.[key] ?? defaultValue
    if (input.type === 'checkbox') {
      input.checked = value === true
      updateCheckboxClass(input)
    } else {
      input.value = value
    }
  }
  const editable = state.canEditPadSettings
  for (const input of settingsPanel.querySelectorAll('input,select')) {
    if (input.id.startsWith('pad-setting-')) input.disabled = !editable
    if (input.id.startsWith('setting-')) input.disabled = !!padSettings.enforceSettings && !editable
  }
  setHidden($('#pad-settings-title').parentElement, !state.padWideSettingsEnabled)
  setHidden($('#delete-pad-section'), state.readOnlyId != null)
  setHidden($('#delete-pad'), !state.canDeletePad)
  setHidden($('#delete-pad-with-token'), !state.canDeleteWithToken)
}

async function readPadSettings({populate = false} = {}) {
  if (padSettingsSave) return
  const controller = state.updatesController
  const version = ++padSettingsVersion
  const settings = await request(padUrl(`/settings?mapper=${encodeURIComponent(authorMapper)}&name=${encodeURIComponent(state.authorName)}`))
  if (controller !== state.updatesController || version !== padSettingsVersion) return

  const wasEnforced = !!state.padSettings?.enforceSettings && !state.canEditPadSettings
  const isEnforced = !!settings.options.enforceSettings && !settings.canEditPadSettings
  state.canEditPadSettings = settings.canEditPadSettings
  state.padWideSettingsEnabled = settings.enablePadWideSettings
  state.canDeletePad = settings.canDeletePad
  state.canDeleteWithToken = settings.canDeleteWithToken
  state.padSettings = settings.options
  if (populate || wasEnforced || isEnforced) applyViewSettings(effectiveViewSettings())
  if (populate || !settingsPanel.hidden) fillSettingsForm(state.padSettings)
}

async function loadSettings() {
  const controller = state.updatesController
  await sendPresence()
  if (controller !== state.updatesController) return
  const [, authorData] = await Promise.all([
    readPadSettings({populate: true}),
    request(padUrl(`/authors?mapper=${encodeURIComponent(authorMapper)}&name=${encodeURIComponent(state.authorName)}`)),
  ])
  if (controller !== state.updatesController) return
  $('#author-name').value = authorData.self.name || state.authorName
  renderParticipants(authorData.contributors)
  renderAuthorColors(authorData.palette, authorData.self.colorId)
}

function renderParticipants(participants = []) {
  const list = $('#active-users')
  list.replaceChildren()
  const activeVariables = new Set()
  for (const participant of participants) {
    const item = document.createElement('li')
    const swatch = document.createElement('span')
    swatch.className = 'participant-color'
    swatch.style.backgroundColor = participant.color
    item.append(swatch, document.createTextNode(participant.name))
    list.append(item)
    const variable = `--author${participant.id.replace(/[^A-Za-z0-9_-]/g, '_')}`
    if (editor.style.getPropertyValue(variable) !== participant.color) editor.style.setProperty(variable, participant.color)
    activeVariables.add(variable)
  }
  for (const variable of state.activeAuthorVariables) {
    if (!activeVariables.has(variable)) editor.style.removeProperty(variable)
  }
  state.activeAuthorVariables = activeVariables
  $('#user-count').textContent = String(participants.length || 1)
}

function renderAuthorColors(palette, selected) {
  const colors = $('#author-colors')
  colors.replaceChildren()
  palette.forEach((color, colorId) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'author-color-swatch'
    button.style.backgroundColor = color
    uiLanguage.label(button, '作者颜色 {0}', colorId + 1)
    button.setAttribute('aria-pressed', String(colorId === selected))
    button.addEventListener('click', async () => {
      await request(padUrl('/author'), {method: 'PUT', body: JSON.stringify({...identity(), colorId})})
      renderAuthorColors(palette, colorId)
      await refreshParticipants()
    })
    colors.append(button)
  })
}

async function refreshParticipants() {
  if (!state.padId || state.readOnlyId) return
  const controller = state.updatesController
  const authors = await request(padUrl(`/authors?mapper=${encodeURIComponent(authorMapper)}&name=${encodeURIComponent(state.authorName)}`))
  if (controller !== state.updatesController) return
  renderParticipants(authors.contributors)
  renderAuthorColors(authors.palette, authors.self.colorId)
}

async function refreshPadSettings() {
  if (!state.padId || state.readOnlyId) return
  try { await readPadSettings() }
  catch (error) { console.warn('Could not refresh Pad settings:', error.message) }
}

async function sendPresence() {
  if (!state.padId || state.readOnlyId) return
  try { await request(padUrl('/presence'), {method: 'POST', body: JSON.stringify({...identity(), sessionId: presenceSessionId})}) }
  catch (error) { setHidden(appError, false); appError.textContent = error.message }
}

async function leavePresence() {
  clearInterval(state.presenceTimer)
  if (state.padId && !state.readOnlyId) {
    await request(padUrl('/presence'), {
      method: 'DELETE',
      body: JSON.stringify({mapper: authorMapper, sessionId: presenceSessionId}),
    }).catch(() => {})
  }
}

function mergePadSettings(earlier, later) {
  return {...earlier, ...later, view: {...earlier?.view, ...later.view}}
}

function savePadSettings(change) {
  pendingPadSettings = mergePadSettings(pendingPadSettings, change)
  padSettingsVersion++
  if (padSettingsSave) return

  const url = padUrl('/settings')
  const author = identity()
  const controller = state.updatesController
  padSettingsSave = (async () => {
    while (pendingPadSettings) {
      const options = pendingPadSettings
      pendingPadSettings = null
      try {
        const result = await request(url, {method: 'PUT', body: JSON.stringify({options, ...author})})
        if (controller === state.updatesController) {
          state.canEditPadSettings = result.canEditPadSettings
          state.padSettings = result.options
        }
      } catch (error) {
        if (pendingPadSettings) pendingPadSettings = mergePadSettings(options, pendingPadSettings)
        else if (controller === state.updatesController) showAppError(error)
      }
    }
    // Keep the controls responsive. Only refill them after the newest edit is saved.
    if (controller === state.updatesController) {
      applyViewSettings(effectiveViewSettings())
      fillSettingsForm(state.padSettings)
    }
  })().finally(() => { padSettingsSave = null })
}

function bindSettingsForm() {
  for (const [id, key] of [
    ['setting-show-chat', 'showChat'], ['setting-sticky-chat', 'alwaysShowChat'],
    ['setting-chat-users', 'chatAndUsers'], ['setting-author-colors', 'showAuthorColors'],
    ['setting-fade-authors', 'fadeInactiveAuthorColors'], ['setting-line-numbers', 'showLineNumbers'],
    ['setting-rtl', 'rtlIsTrue'], ['setting-dark-mode', 'darkMode'],
  ]) $(`#${id}`).addEventListener('change', (event) => persistUserSetting(key, event.currentTarget.checked))
  $('#setting-font').addEventListener('change', (event) => persistUserSetting('padFontFamily', event.currentTarget.value))
  $('#setting-language').addEventListener('change', (event) => persistUserSetting('lang', event.currentTarget.value))

  for (const [id, [key, , section]] of Object.entries(padSettingsFields)) {
    $(`#${id}`).addEventListener('change', (event) => {
      if (!state.canEditPadSettings || state.readOnlyId) return
      const input = event.currentTarget
      const change = {[key]: input.type === 'checkbox' ? input.checked : input.value}
      savePadSettings(section ? {[section]: change} : change)
    })
  }
  $('#author-name').addEventListener('change', async () => {
    state.authorName = $('#author-name').value.trim().slice(0, 128) || 'Dopame 用户'
    localStorage.setItem('etherpad.author-name', state.authorName)
    await request(padUrl('/author'), {method: 'PUT', body: JSON.stringify({...identity(), name: state.authorName})})
    const authors = await request(padUrl(`/authors?mapper=${encodeURIComponent(authorMapper)}&name=${encodeURIComponent(state.authorName)}`))
    renderParticipants(authors.contributors)
  })
}

function saveUndoState(value, group = 'command') {
  if (typeof value === 'string' && state.pendingUndoEntries.size) {
    const last = [...state.pendingUndoEntries.keys()].at(-1)
    if (state.pendingUndoEntries.get(last) === null) state.pendingUndoEntries.set(last, value)
  }
  const entry = typeof value === 'string' ? {
    html: value,
    generation: state.remoteEditGeneration,
  } : value
  if (entry.html === undefined || state.undoStack.at(-1)?.html !== entry.html) {
    state.undoStack.push(entry)
    if (state.undoStack.length > 100) state.undoStack.shift()
  }
  state.undoEditGroup = entry.html === undefined ? null : state.undoStack.at(-1)
  state.redoStack.length = 0
  state.undoGroupAt = Date.now()
  state.undoGroupKind = group
}

function restoreUndoState(from, to) {
  if (from.length === 0 || state.serverEdit) return
  const entry = from[from.length - 1]
  void applyServerEdit(async () => {
    if (entry.authorshipRevision != null) {
      return request(padUrl('/authorship'), {
        method: 'POST',
        body: JSON.stringify({undoRevision: entry.authorshipRevision, ...identity()}),
      })
    }
    const changedRemotely = entry.generation !== state.remoteEditGeneration
    if (changedRemotely && entry.firstRevision != null && !entry.unmappedEdit) {
      return request(padUrl('/undo'), {
        method: 'POST',
        body: JSON.stringify({firstRevision: entry.firstRevision, lastRevision: entry.lastRevision, ...identity()}),
      })
    }
    if (changedRemotely) {
      throw new Error(uiLanguage.get('其他窗口已修改 Pad，无法安全撤销这次编辑。'))
    }
    return request(padUrl(), {
      method: 'PUT',
      body: JSON.stringify({html: entry.html, baseRevision: state.baseRevision, requireCurrentRevision: true, ...identity()}),
    })
  }, (result, before) => {
    from.pop()
    state.undoGroupKind = ''
    state.undoEditGroup = null
    if (entry.authorshipRevision != null) {
      if (result.authorshipRevision != null) to.push({authorshipRevision: result.authorshipRevision})
    } else if (result.editRevision != null) {
      to.push({
        html: before,
        generation: state.remoteEditGeneration,
        firstRevision: result.editRevision,
        lastRevision: result.editRevision,
      })
    }
  })
}

function noteRemoteEdit() {
  state.remoteEditGeneration++
  state.undoGroupKind = ''
  state.undoEditGroup = null
}

const debounceSave = () => {
  if (state.undoEditGroup) state.pendingUndoEntries.set(state.undoEditGroup, null)
  state.dirty = true
  setSyncStatus('pending', '本地更改尚未同步…')
  clearTimeout(state.timer)
  state.timer = setTimeout(savePad, 180)
}

function nextSave() {
  const current = editor.innerHTML
  const encoder = new TextEncoder()
  const entries = []
  const snapshots = []
  const baseRevision = state.baseRevision
  const draft = state.saveDraft
  let bytes = draft ? encoder.encode(JSON.stringify(draft)).length : 0
  for (const [entry, checkpoint] of state.pendingUndoEntries) {
    const html = checkpoint ?? current
    bytes += encoder.encode(JSON.stringify(html)).length + 1
    // Leave room for the other fields in the gateway's 2 MiB JSON request.
    if (entries.length && (entries.length >= 100 || bytes > 1_900_000)) break
    entries.push(entry)
    snapshots.push(html)
  }
  for (const entry of entries) state.pendingUndoEntries.delete(entry)
  const html = snapshots.pop() ?? current
  const saveId = `${presenceSessionId}-${++saveSequence}`
  return {entries, html, body: JSON.stringify({html, baseRevision, checkpoints: snapshots, draft, saveId, ...identity()})}
}

async function savePad() {
  if (!state.padId || state.saving || state.composing || !state.dirty) return
  const save = state.pendingSave ??= nextSave()
  const {html, entries, body} = save
  let retry = true
  state.saving = true
  try {
    const result = await request(padUrl(), {method: 'PUT', body})
    if (result.rebase) noteRemoteEdit()
    for (const [index, entry] of entries.entries()) {
      const revision = result.editRevisions[index]
      if (revision == null) continue
      if (entry.lastRevision != null && entry.lastRevision + 1 !== revision) entry.unmappedEdit = true
      entry.firstRevision ??= revision
      entry.lastRevision = revision
    }
    state.pendingSave = null
    state.dirty = state.pendingUndoEntries.size > 0 || editor.innerHTML !== html
    state.saveDraft = state.dirty && result.rebase ? {html, rebase: result.rebase} : null
    state.baseRevision = result.revisionCount - 1
    state.observedRevision = Math.max(state.observedRevision, state.baseRevision)
    if (!state.dirty && result.html !== html) {
      // Normalize the confirmed revision before the next edit. Keep the caret
      // at the same text offset where the platform supplied one.
      replaceEditor(authorAwareHtml(result))
    }
    if (state.pendingRemote && state.pendingRemote.revision <= state.baseRevision) {
      state.pendingRemote = null
    } else if (!state.dirty && state.pendingRemote) {
      noteRemoteEdit()
      replaceEditor(state.pendingRemote.html)
      state.baseRevision = state.pendingRemote.revision
      state.pendingRemote = null
    }
    setSyncStatus(state.dirty ? 'pending' : 'ready', state.dirty ? '还有更改等待同步…' : '已同步 · 实时协作已开启')
    updateRevisionSlider(state.baseRevision + 1)
    updateLineNumbers()
    return true
  } catch (error) {
    if (error.status === 400 || error.status === 413) {
      state.pendingSave = null
      for (const entry of entries) entry.unmappedEdit = true
      retry = state.pendingUndoEntries.size > 0 || editor.innerHTML !== html
    }
    setSyncStatus('error', '同步失败：{0}', error.message)
    return false
  } finally {
    state.saving = false
    if (retry && state.dirty && !state.composing) state.timer = setTimeout(savePad, 700)
  }
}

function updateRevisionSlider(count) {
  state.revisionCount = count
  if (!historyPanel.hidden) return
  revisionSlider.max = String(Math.max(0, count - 1))
}

function updateChatToggle() {
  chatCount.textContent = String(state.chatUnread)
  chatToggle.classList.toggle('has-unread', state.chatUnread > 0)
  chatToggle.setAttribute('aria-expanded', String(!chatPanel.hidden && !chatPanel.classList.contains('panel-closing')))
  if (state.chatOpen) uiLanguage.label(chatToggle, '关闭聊天')
  else if (state.chatUnread) uiLanguage.label(chatToggle, '打开聊天（{0} 条未读）', state.chatUnread)
  else uiLanguage.label(chatToggle, '打开聊天')
}

function chatMessageItem(message) {
  const item = document.createElement('li')
  const author = document.createElement('strong')
  if (message.userName) author.textContent = message.userName
  else uiLanguage.text(author, '协作者')
  item.append(author)
  const date = new Date(message.time)
  if (Number.isFinite(message.time) && Number.isFinite(date.valueOf())) {
    const time = document.createElement('time')
    time.dateTime = date.toISOString()
    time.textContent = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    time.title = date.toLocaleString(document.documentElement.lang)
    item.append(time)
  }
  item.append(document.createTextNode(` ${message.text ?? ''}`))
  return item
}

function scrollChatToEnd() {
  chatList.scrollTop = chatList.scrollHeight
}

function appendChatMessages(messages, head) {
  const incoming = messages.filter(({index}) => index > state.chatHead)
  state.chatHead = Math.max(state.chatHead, head)
  if (!incoming.length) return
  const visible = state.chatOpen && !chatPanel.hidden && historyPanel.hidden
  const follow = visible && chatList.scrollHeight - chatList.clientHeight - chatList.scrollTop <= 24
  chatList.append(...incoming.map(chatMessageItem))
  if (follow) scrollChatToEnd()
  if (!visible) {
    state.chatUnread += incoming.filter(({customMetadata}) => customMetadata?.dopameChatSession !== presenceSessionId).length
    updateChatToggle()
  }
}

async function loadChatHistory(controller, {before, limit, initial = false}) {
  const {signal} = controller
  chatLoadOlder.disabled = true
  try {
    const page = await request(padUrl(`/chat?before=${before}&limit=${limit}`), {signal})
    if (signal.aborted) return
    const previousHeight = chatList.scrollHeight
    const previousTop = chatList.scrollTop
    chatList.prepend(...page.messages.map(chatMessageItem))
    state.chatBefore = page.before
    setHidden(chatLoadOlder, state.chatBefore === 0)
    if (!chatPanel.hidden) {
      if (initial) scrollChatToEnd()
      else {
        if (chatLoadOlder.hidden) chatList.focus({preventScroll: true})
        chatList.scrollTop = previousTop + chatList.scrollHeight - previousHeight
      }
    }
  } catch (error) {
    if (!signal.aborted) {
      chatError.textContent = error.message
      state.chatBefore = before
      setHidden(chatLoadOlder, before === 0)
    }
  } finally {
    if (!signal.aborted) chatLoadOlder.disabled = false
  }
}

async function refreshChat() {
  const padId = state.padId
  if (!padId) return
  const controller = state.updatesController
  try {
    const result = await request(padUrl(`/chat?after=${state.chatHead}`), {signal: controller.signal})
    if (controller !== state.updatesController) return
    appendChatMessages(result.messages, result.head)
  } catch (error) {
    if (controller === state.updatesController) chatError.textContent = error.message
  }
}

async function refreshPad(padId, controller) {
  const {signal} = controller
  while (state.padId === padId && !signal.aborted) {
    try {
      const update = await request(padUrl(`/updates?revision=${state.observedRevision}&chatAfter=${state.chatHead}`), {signal})
      if (signal.aborted || state.padId !== padId) return
      if (!update) {
        if (syncStatus.dataset.state === 'error' && !state.dirty && !state.saving) setSyncStatus('ready', '已连接 · 实时协作已开启')
        continue
      }

      const revision = update.revisionCount - 1
      state.observedRevision = Math.max(state.observedRevision, revision)
      updateRevisionSlider(update.revisionCount)
      if (update.html !== undefined && revision > state.baseRevision && !state.dirty && !state.saving && !state.composing && !state.serverEdit) {
        noteRemoteEdit()
        replaceEditor(authorAwareHtml(update))
        state.baseRevision = revision
        state.pendingRemote = null
        setSyncStatus('ready', '收到其他窗口的更新 · 已同步')
      } else if (update.html !== undefined && revision > state.baseRevision) {
        if (!state.pendingRemote || revision > state.pendingRemote.revision) {
          state.pendingRemote = {revision, html: authorAwareHtml(update)}
        }
      }
      appendChatMessages(update.messages, update.chatHead)
    } catch (error) {
      if (signal.aborted || state.padId !== padId) return
      setSyncStatus('error', '连接中断：{0}', error.message)
      await new Promise((resolve) => setTimeout(resolve, 700))
    }
  }
}

let switchingPads = false

async function openPad(padId, options = {}) {
  if (switchingPads || state.composing) throw new Error(uiLanguage.get('请等待当前操作完成。'))
  switchingPads = true
  const previousEditable = editor.contentEditable
  const previousController = state.updatesController
  editor.contentEditable = 'false'
  try {
    await switchPad(padId, options)
  } finally {
    switchingPads = false
    if (state.updatesController === previousController) editor.contentEditable = previousEditable
  }
}

async function switchPad(padId, {readOnlyId = null, deletionToken = null, editKey = null} = {}) {
  const name = String(padId || '').trim()
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(name)) throw new Error(uiLanguage.get('Pad 名称仅支持 1–64 位字母、数字、下划线和连字符。'))
  if (state.padId === name && state.readOnlyId === readOnlyId) return
  await finishSaving()
  const accessEditKey = typeof editKey === 'string' && editKeyPattern.test(editKey) ? editKey : null
  const access = await request(`/dopame/api/pads/${encodeURIComponent(name)}/access?id=${encodeURIComponent(name)}${readOnlyId ? `&readOnlyId=${encodeURIComponent(readOnlyId)}` : ''}`, {
    accessReadOnlyId: readOnlyId, accessEditKey,
  })
  readOnlyId = access.readOnlyId
  const pad = await request(`/dopame/api/pads/${encodeURIComponent(name)}`, {accessReadOnlyId: readOnlyId, accessEditKey})
  if (!readOnlyId) rememberSharedEditKey(name, accessEditKey)
  await leavePresence()
  state.readOnlyId = readOnlyId
  state.deletionToken = deletionToken
  state.canDeleteWithToken = false
  state.updatesController?.abort()
  stopTimesliderPlayback()
  closeRevisionComparison()
  state.padId = name
  state.displayedRevision = null
  setHidden(copyRevisionModal, true)
  editor.contentEditable = String(!state.readOnlyId)
  editor.setAttribute('aria-readonly', String(!!state.readOnlyId))
  setHidden($('#import-actions'), !!state.readOnlyId)
  importFile.disabled = !!state.readOnlyId
  selectImportFile(null)
  state.authorName = localStorage.getItem('etherpad.author-name') || 'Dopame 用户'
  state.revisionCount = pad.revisionCount
  state.baseRevision = pad.revisionCount - 1
  state.observedRevision = state.baseRevision
  state.pendingRemote = null
  state.chatHead = pad.chatHead ?? -1
  state.chatBefore = 0
  state.chatUnread = 0
  state.chatOpen = false
  state.shareReadOnlyId = null
  shareLink.value = ''
  shareEmbed.value = ''
  state.usersOpen = false
  state.undoStack.length = 0
  state.redoStack.length = 0
  state.pendingUndoEntries.clear()
  state.pendingSave = null
  state.saveDraft = null
  state.undoEditGroup = null
  state.remoteEditGeneration = 0
  state.undoGroupAt = 0
  state.undoGroupKind = ''
  chatList.replaceChildren()
  chatInput.value = ''
  chatError.textContent = ''
  chatSubmit.disabled = false
  setHidden(chatLoadOlder, true)
  state.dirty = false
  editor.innerHTML = authorAwareHtml(pad)
  state.emptyEditorPlaceholder = editor.textContent.trim() === ''
  updateLineNumbers()
  $('#author-name').value = state.authorName
  padTitle.textContent = name
  padTitle.title = name
  setHidden(homePanel, true)
  setHidden(editorPanel, false)
  setHidden($('#pad-toolbar'), false)
  setHidden($('#pad-live-view'), false)
  setHidden(historyPanel, true)
  setHidden(exportPanel, true)
  setHidden(settingsPanel, true)
  setHidden(sharePanel, true)
  setHidden(usersPanel, true)
  setHidden(chatPanel, !state.chatOpen)
  updateChatToggle()
  setSyncStatus('ready', '已连接 · 实时协作已开启')
  updateRevisionSlider(pad.revisionCount)
  const controller = new AbortController()
  state.updatesController = controller
  void refreshPad(name, controller)
  if (!state.readOnlyId) rememberPad(name)
  setWindowTitle(`${name} · Etherpad`)
  if (state.chatHead >= 0) void loadChatHistory(controller, {before: state.chatHead + 1, limit: 100, initial: true})
  await loadSettings()
  for (const button of document.querySelectorAll('#pad-toolbar button')) {
    button.disabled = !!state.readOnlyId && !['open-history', 'open-import-export', 'open-share', 'new-pad', 'open-users'].includes(button.id)
  }
  $('#open-settings').disabled = !!state.readOnlyId
  if (state.readOnlyId) setHidden(chatToggle, true)
  if (state.readOnlyId) {
    setHidden(chatPanel, true)
    state.chatOpen = false
  } else {
    applyViewSettings(effectiveViewSettings())
  }
  setHidden($('#delete-pad'), !!state.readOnlyId || !state.canDeletePad)
  setHidden($('#delete-pad-with-token'), !!state.readOnlyId || !state.canDeleteWithToken)
  if (!state.readOnlyId) {
    state.presenceTimer = setInterval(() => {
      void sendPresence().then(refreshParticipants).catch((error) => console.warn('Could not refresh participants:', error.message))
      void refreshPadSettings()
    }, 5000)
  }
  const hash = new URLSearchParams({pad: name})
  if (state.readOnlyId) {
    document.body.dataset.padId = name
    document.body.dataset.readOnlyId = state.readOnlyId
    history.replaceState(null, '', desktopPadPath(readOnlyPadPath(state.readOnlyId)))
  } else {
    document.body.removeAttribute('data-read-only-id')
    document.body.removeAttribute('data-pad-id')
    history.replaceState({etherpadPadId: name, etherpadView: 'live'}, '', desktopPadPath(`/#${hash}`))
  }
  const showDeletionToken = !!state.deletionToken && !localStorage.getItem(scopedStorageKey(`etherpad.deletion-token-shown.${name}`))
  $('#deletion-token-value').value = showDeletionToken ? state.deletionToken : ''
  $('#deletion-token-copy-status').textContent = ''
  setHidden($('#deletion-token-modal'), !showDeletionToken)
}

// On first launch the bundled dependency archive is expanded into app data.
async function waitForBackend() {
  const submitButtons = createForm.querySelectorAll('button[type="submit"]')
  for (const button of submitButtons) button.disabled = true
  uiLanguage.text(homeError, '正在启动 Etherpad…')
  const deadline = Date.now() + (remoteServer ? 12_000 : 120_000)
  while (Date.now() < deadline) {
    try {
      await request('/health', remoteServer ? {signal: AbortSignal.timeout(4000)} : undefined)
      homeError.textContent = ''
      for (const button of submitButtons) button.disabled = false
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 600))
    }
  }
  uiLanguage.text(homeError, '连接 Etherpad 超时，请重新打开应用。')
}

const backendReady = waitForBackend()

function readOnlyPadPath(readOnlyId) {
  return `/read-only/${encodeURIComponent(readOnlyId)}`
}

function sharedRevision(route) {
  const value = route.get('rev')
  const revision = Number(value)
  return /^\d+$/.test(value ?? '') && Number.isSafeInteger(revision) ? revision : null
}

async function openSharedPad(value) {
  const invalidLink = () => new Error(uiLanguage.get('请输入有效的 Etherpad 分享链接。'))
  let url
  try { url = new URL(value, sharedServer || location.origin) }
  catch { throw invalidLink() }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search) throw invalidLink()
  const route = new URLSearchParams(url.hash.slice(1))
  const readOnlyId = /^\/read-only\/([^/]+)$/.exec(url.pathname)?.[1]
  const padId = route.get('pad')
  const isServerAddress = !url.hash && url.pathname === '/'
  if (!readOnlyId && (url.pathname !== '/' || (!padId && !isServerAddress))) throw invalidLink()

  if (url.origin !== (sharedServer || location.origin)) {
    if (location.origin !== desktopOrigin) throw invalidLink()
    if (url.origin === location.origin) {
      location.href = `${url.pathname}${url.hash}`
      return
    }
    try {
      const response = await fetch(`${url.origin}/dopame/shared`, {signal: AbortSignal.timeout(8000)})
      if (!response.ok || (await response.json()).sharedPadProtocol !== 1) throw invalidLink()
    } catch { throw new Error(uiLanguage.get('无法连接 Etherpad 共享服务，请检查地址。')) }
    await finishSaving()
    await leavePresence()
    if (readOnlyId) route.set('readonly', readOnlyId)
    const query = new URLSearchParams({server: url.origin})
    const hash = route.toString()
    location.href = `/?${query}${hash ? `#${hash}` : ''}`
    return
  }

  if (isServerAddress && sharedServer) return
  if (readOnlyId) {
    const context = await request(`/dopame/api/read-only/${readOnlyId}`)
    await openPad(context.padId, {readOnlyId: context.readOnlyId})
  } else {
    if (!padId) throw invalidLink()
    await openPad(padId, {readOnlyId: route.get('readonly'), editKey: route.get('edit')})
  }
  if (route.get('view') === 'timeslider') await openTimeslider(sharedRevision(route))
}

// Dopame's text inputs render selection ranges but don't position them with the mouse.
if (/\bacde\//.test(navigator.userAgent)) {
  const measure = document.createElement('canvas').getContext('2d')
  const words = new Intl.Segmenter(undefined, {granularity: 'word'})
  let nameDrag = null
  let nameWasDragged = false

  function padNameOffset(clientX) {
    const input = padNameInput
    const rect = input.getBoundingClientRect()
    if (clientX <= rect.left) return 0
    if (clientX >= rect.right) return input.value.length
    const style = getComputedStyle(input)
    const x = clientX - rect.left - input.clientLeft - parseFloat(style.paddingLeft) + input.scrollLeft
    if (x <= 0) return 0
    measure.font = style.font
    const value = input.value
    const offsets = Array.from(caretCharacters.segment(value), ({index}) => index)
    offsets.push(value.length)
    const widthAt = (index) => measure.measureText(value.slice(0, offsets[index])).width
    let first = 0
    let last = offsets.length - 1
    while (last - first > 1) {
      const middle = Math.floor((first + last) / 2)
      if (widthAt(middle) < x) first = middle
      else last = middle
    }
    return offsets[x - widthAt(first) < widthAt(last) - x ? first : last]
  }

  function selectPadName(anchor, focus) {
    padNameInput.setSelectionRange(Math.min(anchor, focus), Math.max(anchor, focus),
      anchor === focus ? 'none' : anchor < focus ? 'forward' : 'backward')
  }

  padNameInput.addEventListener('pointerdown', (event) => {
    if (!measure || event.button !== 0 || event.pointerType !== 'mouse' || padNameInput.disabled) return
    event.preventDefault()
    const offset = padNameOffset(event.clientX)
    const previousAnchor = padNameInput.selectionDirection === 'backward'
      ? padNameInput.selectionEnd : padNameInput.selectionStart
    const anchor = event.shiftKey ? previousAnchor : offset
    padNameInput.focus()
    selectPadName(anchor, offset)
    nameDrag = {id: event.pointerId, anchor, x: event.clientX}
    nameWasDragged = false
  })

  function extendPadNameSelection(event) {
    if (event.pointerId !== nameDrag?.id) return
    if (Math.abs(event.clientX - nameDrag.x) >= 3) nameWasDragged = true
    if (nameWasDragged) selectPadName(nameDrag.anchor, padNameOffset(event.clientX))
  }

  window.addEventListener('pointermove', (event) => {
    if (event.buttons & 1) extendPadNameSelection(event)
  })
  window.addEventListener('pointerup', (event) => {
    extendPadNameSelection(event)
    if (event.pointerId === nameDrag?.id) nameDrag = null
  })
  window.addEventListener('pointercancel', () => { nameDrag = null })
  padNameInput.addEventListener('blur', () => { nameDrag = null })
  padNameInput.addEventListener('dblclick', (event) => {
    if (!measure || event.button !== 0 || nameWasDragged) return
    const offset = padNameOffset(event.clientX)
    const word = words.segment(padNameInput.value).containing(offset)
    if (word) selectPadName(word.index, word.index + word.segment.length)
  })
}

createForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  homeError.textContent = ''
  const value = padNameInput.value.trim()
  try {
    if (event.submitter?.id === 'open-shared-pad' || /^(https?:\/\/|\/|#)/i.test(value)) {
      await openSharedPad(value)
      return
    }
    const padId = value || `pad-${Date.now().toString(36)}`
    const result = await request('/dopame/api/pads', {method: 'POST', body: JSON.stringify({padId, ...identity()})})
    rememberSharedEditKey(padId, result.editKey)
    await openPad(padId, {deletionToken: result.deletionToken})
  } catch (error) {
    homeError.textContent = error.message
  }
})

async function finishSaving({waitForServerEdit = true} = {}) {
  if (waitForServerEdit) await state.serverEdit
  while (state.saving) await new Promise((resolve) => setTimeout(resolve, 30))
  while (state.dirty) {
    clearTimeout(state.timer)
    if (!await savePad()) throw new Error(uiLanguage.get('还有更改尚未保存，请检查连接。'))
  }
  await padSettingsSave
}

$('#new-pad').addEventListener('click', async () => {
  if (switchingPads) return
  try { await finishSaving() }
  catch (error) { syncStatus.textContent = error.message; return }
  state.updatesController?.abort()
  state.updatesController = null
  await leavePresence()
  state.padId = null
  state.historyRequest++
  setHidden(exportPanel, true)
  state.export = null
  setWindowTitle('Etherpad')
  uiLanguage.use(readUserSettings().lang)
  setHidden(editorPanel, true)
  setHidden(homePanel, false)
  renderRecentPads()
  history.replaceState(null, '', desktopPadPath('/'))
})

editor.addEventListener('beforeinput', (event) => {
  if (state.serverEdit) {
    event.preventDefault()
    return
  }
  if (event.inputType === 'historyUndo') {
    event.preventDefault()
    restoreUndoState(state.undoStack, state.redoStack)
    return
  }
  if (event.inputType === 'historyRedo') {
    event.preventDefault()
    restoreUndoState(state.redoStack, state.undoStack)
    return
  }
  state.inputBefore = editor.innerHTML
})
editor.addEventListener('input', (event) => {
  if (state.emptyEditorPlaceholder) {
    state.emptyEditorPlaceholder = false
    if (event.inputType !== 'insertParagraph' && editor.firstChild?.nodeName === 'BR' && editor.textContent?.trim()) {
      editor.firstChild.remove()
    }
  }
  updateLineNumbers()
  if (state.inputBefore != null && state.inputBefore !== editor.innerHTML) {
    const group = /^(insertText|deleteContentBackward|deleteContentForward)$/.test(event.inputType)
      ? 'typing'
      : event.inputType
    const coalesce = group === 'typing' && state.undoGroupKind === group && Date.now() - state.undoGroupAt < 800
    if (!coalesce) saveUndoState(state.inputBefore, group)
  }
  state.inputBefore = null
  debounceSave()
})
editor.addEventListener('keydown', (event) => {
  if (editor.contentEditable === 'false' || state.composing || event.isComposing) return
  if (state.serverEdit) {
    if (event.key !== 'Tab') event.preventDefault()
    return
  }
  if (moveEditorCaretWithKey(event)) return
  if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault()
    insertEditorBreak(event.shiftKey)
    return
  }
  if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    if (applyFormat(event.shiftKey ? 'outdent' : 'indent')) event.preventDefault()
    return
  }
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return
  const key = event.key.toLowerCase()
  if (event.shiftKey && (key === 'd' || key === 'k')) {
    event.preventDefault()
    editSelectedLines(key === 'd')
    return
  }
  if (key === 'c' && event.shiftKey) {
    event.preventDefault()
    rememberSelection()
    clearAuthorshipSelection(editorSelection, false)
    return
  }
  if (key === 's' && !event.shiftKey) {
    event.preventDefault()
    if (!event.repeat) void saveRevisionBookmark(false)
    return
  }
  let command = {b: 'bold', i: 'italic', u: 'underline', '5': 'strikethrough', z: event.shiftKey ? 'redo' : 'undo', y: 'redo'}[key]
  if (event.shiftKey) {
    if (key === 'l') command = 'insertUnorderedList'
    if (key === 'n' || key === '1' || event.code === 'Digit1') command = 'insertOrderedList'
  }
  if (!command) return
  event.preventDefault()
  applyFormat(command)
})
editor.addEventListener('compositionstart', () => { state.composing = true; state.inputBefore = editor.innerHTML })
editor.addEventListener('compositionend', () => {
  state.composing = false
  if (state.inputBefore != null && state.inputBefore !== editor.innerHTML) saveUndoState(state.inputBefore, 'composition')
  state.inputBefore = null
  updateLineNumbers()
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

function placeCaretAtRowBoundary(row, end = false) {
  const range = document.createRange()
  if (row.item || row.block) range.selectNodeContents(row.item || row.block)
  else if (row.nodes.length) range.setStartBefore(row.nodes[0])
  else range.selectNodeContents(editor)
  range.collapse(!end)
  selectRange(range)
}

function replaceEditor(html) {
  const selection = getSelection()
  let offsets
  let selectedTextOffsets
  let rowStart = -1
  if (document.activeElement === editor && selection.rangeCount > 0) {
    const selected = selection.getRangeAt(0)
    if (editor.contains(selected.startContainer) && editor.contains(selected.endContainer)) {
      const beforeStart = document.createRange()
      beforeStart.selectNodeContents(editor)
      beforeStart.setEnd(selected.startContainer, selected.startOffset)
      const beforeEnd = document.createRange()
      beforeEnd.selectNodeContents(editor)
      beforeEnd.setEnd(selected.endContainer, selected.endOffset)
      const breaks = [...editor.getElementsByTagName('br')]
      const editorOffset = (range) => range.toString().length + breaks.filter((node) => range.intersectsNode(node)).length
      offsets = {start: editorOffset(beforeStart), end: editorOffset(beforeEnd), textStart: beforeStart.toString().length}
      if (!selected.collapsed) {
        selectedTextOffsets = {start: offsets.textStart, end: beforeEnd.toString().length, text: editor.textContent}
      }
      if (selected.collapsed) {
        const rows = editorRows()
        const [row] = selectedEditorRows(rows, selected)
        if (row && rowOffsetAt(row, selected.startContainer, selected.startOffset) === 0) rowStart = rows.indexOf(row)
      }
    }
  }
  editor.innerHTML = html
  updateLineNumbers()
  if (!offsets) return
  if (selectedTextOffsets?.text === editor.textContent) {
    selectTextOffsets(selectedTextOffsets.start, selectedTextOffsets.end)
    return
  }
  if (rowStart >= 0) {
    const rows = editorRows()
    const row = rows[rowStart]
    if (row) {
      const prefix = rows.slice(0, rowStart).reduce((length, {nodes}) => {
        return length + nodes.reduce((count, node) => count + node.textContent.length, 0)
      }, 0)
      if (offsets.textStart === prefix) {
        const point = rowPointAt(row, 0)
        const range = document.createRange()
        range.setStart(point.node, point.offset)
        range.collapse(true)
        selectRange(range)
        scheduleEditorCaret()
        return
      }
    }
  }
  selectTextOffsets(offsets.start, offsets.end, {includeBreaks: true})
}

function selectTextOffsets(startOffset, endOffset, {includeBreaks = false} = {}) {
  function positionAt(textOffset, preferNext = false) {
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT | (includeBreaks ? NodeFilter.SHOW_ELEMENT : 0))
    let node
    while ((node = walker.nextNode())) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (textOffset < node.length || (textOffset === node.length && !preferNext)) {
          return {node, offset: textOffset}
        }
        textOffset -= node.length
      } else if (node.nodeName === 'BR') {
        if (textOffset <= 1) {
          const siblings = [...node.parentNode.childNodes]
          return {node: node.parentNode, offset: siblings.indexOf(node) + textOffset}
        }
        textOffset--
      }
    }
    return {node: editor, offset: editor.childNodes.length}
  }

  const start = positionAt(startOffset, startOffset !== endOffset && !includeBreaks)
  const end = positionAt(endOffset)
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
  range.collapse(state.emptyEditorPlaceholder)
  selectRange(range)
}

const editorCaret = $('#editor-caret')
const editorLayout = editor.parentElement
let caretFrame = null
let caretBlinkTimer
let verticalCaretGoal = null
const caretCharacters = new Intl.Segmenter(undefined, {granularity: 'grapheme'})

function caretText(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.data
  if (node.nodeName === 'BR') return '\n'
  return [...node.childNodes].map(caretText).join('')
}

function caretRowText(row) {
  // A row's final BR terminates the line, including an empty editing placeholder.
  const nodes = row.nodes.at(-1)?.nodeName === 'BR' ? row.nodes.slice(0, -1) : row.nodes
  return nodes.map(caretText).join('')
}

function rowOffsetAt(row, container, offset) {
  if (!row.nodes.length) return 0
  const prefix = document.createRange()
  prefix.setStartBefore(row.nodes[0])
  prefix.setEnd(container, offset)
  return caretText(prefix.cloneContents()).length
}

function rowPointAt(row, position) {
  let offset = position
  let end = {node: row.caretContainer || row.item || row.block || editor, offset: row.startOffset ?? 0}
  function locate(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.length) return
      end = {node, offset: node.length}
      if (offset <= node.length) return {node, offset}
      offset -= node.length
      return
    }
    if (node.nodeName === 'BR') {
      const parent = node.parentNode
      const index = [...parent.childNodes].indexOf(node)
      if (offset === 0) return {node: parent, offset: index}
      end = {node: parent, offset: index + 1}
      offset--
      return
    }
    for (const child of node.childNodes) {
      const point = locate(child)
      if (point) return point
    }
  }
  for (const node of row.nodes) {
    const point = locate(node)
    if (point) return point
  }
  return end
}

function editorCaretLocation(container, offset, rows) {
  const range = document.createRange()
  range.setStart(container, offset)
  range.collapse(true)
  const row = selectedEditorRows(rows, range)[0] || rows[rows.length - 1]
  return {row, index: rows.indexOf(row), offset: Math.min(rowOffsetAt(row, container, offset), caretRowText(row).length)}
}

function textEdgeRect(node, end) {
  if (!node) return null
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  let text = node.nodeType === Node.TEXT_NODE ? node : walker.nextNode()
  let edge = null
  while (text) {
    if (text.length) {
      edge = text
      if (!end) break
    }
    text = walker.nextNode()
  }
  return edge && editorPointRect(edge, end ? edge.length : 0)
}

function editorPointRect(node, offset) {
  const range = document.createRange()
  range.setStart(node, offset)
  range.collapse(true)
  return range.getBoundingClientRect()
}

function blankEditorRowRect(row) {
  const container = row.caretContainer || editor
  const bounds = container.getBoundingClientRect()
  const style = getComputedStyle(container)
  const height = parseFloat(style.lineHeight) || parseFloat(getComputedStyle(editor).lineHeight)
  const rtl = style.direction === 'rtl'
  const left = rtl
    ? bounds.right - container.clientLeft - parseFloat(style.paddingRight)
    : bounds.left + container.clientLeft + parseFloat(style.paddingLeft)
  let top = bounds.top + container.clientTop + parseFloat(style.paddingTop)
  let breaks = 0
  // Anchor to rendered text so soft wrapping above an empty line is included.
  for (let index = (row.startOffset ?? 0) - 1; index >= 0; index--) {
    const previous = container.childNodes[index]
    if (previous.nodeName === 'BR') {
      breaks++
    } else if (lineBlocks.has(previous.nodeName) || listTag(previous)) {
      top = previous.getBoundingClientRect().bottom
      break
    } else {
      const rect = textEdgeRect(previous, true)
      if (rect?.height) {
        top = rect.top
        break
      }
    }
  }
  return {left, top: top + breaks * height, height}
}

function editorPointFromScreen(x, y, rows) {
  const hit = document.caretPositionFromPoint?.(x, y)
  const point = hit && editor.contains(hit.offsetNode) ? {node: hit.offsetNode, offset: hit.offset} : null
  let onHitLine = false
  if (point?.node.nodeType === Node.TEXT_NODE && point.node.length) {
    const rect = editorPointRect(point.node, point.offset)
    onHitLine = y >= rect.top && y < rect.bottom
    // Leading spaces after a BR can be reported on the preceding visual line.
    if (onHitLine && !/^\s/.test(point.node.data)) return point
  }
  rows ??= editorRows()
  // Dopame can hit the next text node when the pointer is beyond a line's last glyph.
  // Resolve the real boundary on the visual line under the pointer.
  const rtl = getComputedStyle(editor).direction === 'rtl'
  const lineEndTolerance = parseFloat(getComputedStyle(editor).fontSize) * .8
  const isOnLine = (rect) => rect.height > 0 && y >= rect.top && y < rect.top + rect.height
  for (const row of rows) {
    if (row.nodes.every((node) => !node.textContent)) {
      if (isOnLine(blankEditorRowRect(row))) return rowPointAt(row, 0)
      continue
    }
    const end = rowPointAt(row, caretRowText(row).length)
    const endRect = editorPointRect(end.node, end.offset)
    if (isOnLine(endRect) && (rtl ? x <= endRect.right + lineEndTolerance : x >= endRect.left - lineEndTolerance)) return end
    if (onHitLine && row.nodes.some((node) => node.contains(point.node))) return point
    const start = rowPointAt(row, 0)
    const startRect = editorPointRect(start.node, start.offset)
    if (isOnLine(startRect) && (rtl ? x >= startRect.left - 1 : x <= startRect.right + 1)) return start
  }
  return point
}

function verticalCaretPoint(selection, rows, current, direction) {
  const range = document.createRange()
  range.setStart(selection.focusNode, selection.focusOffset)
  range.collapse(true)
  const rect = editorCaretRect(range)
  const lineHeight = parseFloat(getComputedStyle(editor).lineHeight)
  verticalCaretGoal ??= {x: rect.left, offset: current.offset}
  const adjacentRow = rows[current.index + direction]
  if (adjacentRow && !caretRowText(adjacentRow)) {
    const adjacentRect = blankEditorRowRect(adjacentRow)
    if (Math.abs(adjacentRect.top - rect.top - direction * lineHeight) < lineHeight / 2) {
      return rowPointAt(adjacentRow, 0)
    }
  }
  const candidate = editorPointFromScreen(verticalCaretGoal.x, rect.top + rect.height / 2 + direction * lineHeight, rows)
  if (candidate) {
    range.setStart(candidate.node, candidate.offset)
    range.collapse(true)
    const distance = direction * (editorCaretRect(range).top - rect.top)
    if (distance > lineHeight / 2 && distance < lineHeight * 1.5) return candidate
  }

  if (!adjacentRow) return null
  const text = caretRowText(adjacentRow)
  const offset = caretCharacters.segment(text).containing(verticalCaretGoal.offset)?.index ?? text.length
  return rowPointAt(adjacentRow, offset)
}

function moveEditorCaretWithKey(event) {
  const key = event.key
  const vertical = key === 'ArrowUp' || key === 'ArrowDown'
  if (!vertical) verticalCaretGoal = null
  const lineBoundary = key === 'Home' || key === 'End'
  const documentBoundary = event.ctrlKey && lineBoundary
  if (event.metaKey || event.altKey || (event.ctrlKey && !documentBoundary)) return false
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return false
  const selection = getSelection()
  if (!selection.rangeCount || !editor.contains(selection.focusNode)) return false

  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight'
  const rtl = editor.dir === 'rtl'
  const forward = horizontal ? (key === 'ArrowRight') !== rtl : key === 'ArrowDown' || key === 'End'
  if (horizontal && !selection.isCollapsed && !event.shiftKey) {
    const range = selection.getRangeAt(0).cloneRange()
    range.collapse(!forward)
    selectRange(range)
    event.preventDefault()
    return true
  }

  const rows = editorRows()
  const current = editorCaretLocation(selection.focusNode, selection.focusOffset, rows)
  let {row, offset} = current
  let point
  if (horizontal) {
    const text = caretRowText(row)
    const character = caretCharacters.segment(text).containing(forward ? offset : offset - 1)
    if (character) {
      offset = character.index + (forward ? character.segment.length : 0)
    } else {
      row = rows[current.index + (forward ? 1 : -1)]
      if (!row) return false
      offset = forward ? 0 : caretRowText(row).length
    }
  } else if (lineBoundary) {
    if (documentBoundary) row = forward ? rows.at(-1) : rows[0]
    offset = forward ? caretRowText(row).length : 0
  } else {
    point = verticalCaretPoint(selection, rows, current, forward ? 1 : -1)
  }

  event.preventDefault()
  if (vertical && !point) return true
  point ??= rowPointAt(row, offset)
  if (event.shiftKey) selection.setBaseAndExtent(selection.anchorNode, selection.anchorOffset, point.node, point.offset)
  else selection.collapse(point.node, point.offset)
  if (documentBoundary) {
    editorLayout.scrollTop = forward ? editorLayout.scrollHeight : 0
    window.scrollTo(0, forward ? document.documentElement.scrollHeight : 0)
  }
  rememberSelection()
  scheduleEditorCaret()
  return true
}

let mouseSelection = null
let draggedSelection = false
let lastEditorClick = null

editor.addEventListener('pointerdown', (event) => {
  mouseSelection = null
  draggedSelection = false
  verticalCaretGoal = null
  if (event.button !== 0 || event.pointerType !== 'mouse' || !editor.isContentEditable) return
  const point = editorPointFromScreen(event.clientX, event.clientY)
  if (!point) return
  const selection = getSelection()
  const anchor = event.shiftKey && editor.contains(selection.anchorNode)
    ? {node: selection.anchorNode, offset: selection.anchorOffset}
    : point
  mouseSelection = {anchor, id: event.pointerId, x: event.clientX, y: event.clientY}
})

function extendMouseSelection(event) {
  if (mouseSelection?.id !== event.pointerId) return
  const {anchor, x, y} = mouseSelection
  if (!draggedSelection && Math.hypot(event.clientX - x, event.clientY - y) < 3) return
  if (!editor.contains(anchor.node)) return
  const point = editorPointFromScreen(event.clientX, event.clientY)
  if (!point) return
  draggedSelection = true
  getSelection().setBaseAndExtent(anchor.node, anchor.offset, point.node, point.offset)
  rememberSelection()
  scheduleEditorCaret()
}

window.addEventListener('pointermove', extendMouseSelection)
window.addEventListener('pointerup', (event) => {
  extendMouseSelection(event)
  mouseSelection = null
})
window.addEventListener('pointercancel', () => { mouseSelection = null })

function scheduleEditorCaret() {
  if (caretFrame != null) return
  caretFrame = requestAnimationFrame(() => {
    caretFrame = null
    clearTimeout(caretBlinkTimer)
    editorCaret.classList.remove('is-blinking')
    const selection = getSelection()
    if (document.activeElement !== editor || !document.hasFocus() || !editor.isContentEditable ||
        state.composing || !selection.rangeCount || !selection.isCollapsed || !editor.contains(selection.anchorNode)) {
      editorCaret.hidden = true
      return
    }
    const range = selection.getRangeAt(0)
    const rect = editorCaretRect(range)
    const layout = editorLayout.getBoundingClientRect()
    editorCaret.hidden = !rect.height
    if (editorCaret.hidden) return
    editorCaret.style.left = `${rect.left - layout.left + editorLayout.scrollLeft}px`
    editorCaret.style.top = `${rect.top - layout.top + editorLayout.scrollTop + 3}px`
    editorCaret.style.height = `${Math.max(1, rect.height - 6)}px`
    caretBlinkTimer = setTimeout(() => {
      if (!editorCaret.hidden) editorCaret.classList.add('is-blinking')
    }, 300)
  })
}

function editorCaretRect(range) {
  const {startContainer: container, startOffset: offset} = range
  if (container.nodeType === Node.ELEMENT_NODE) {
    const rows = editorRows()
    const row = selectedEditorRows(rows, range)[0]
    if (row) {
      const point = rowPointAt(row, rowOffsetAt(row, container, offset))
      if (point.node.nodeType === Node.TEXT_NODE) {
        const rect = editorPointRect(point.node, point.offset)
        if (rect.height) return rect
      }
      if (!caretRowText(row)) return blankEditorRowRect(row)
    }
    const next = container.childNodes[offset]
    if (next?.nodeName === 'BR') {
      const line = next.getBoundingClientRect()
      if (line.height) return line
    }
  }
  return range.getBoundingClientRect()
}

editor.addEventListener('focus', () => {
  ensureEditorCaret()
  scheduleEditorCaret()
})
editor.addEventListener('blur', () => {
  clearTimeout(caretBlinkTimer)
  editorCaret.hidden = true
  verticalCaretGoal = null
  mouseSelection = null
  lastEditorClick = null
})
editor.addEventListener('click', (event) => {
  // Keep the native word selection for a double-click in place. Some Dopame
  // sessions also increment the click count across separate document rows.
  const repeatedClick = event.detail > 1 && lastEditorClick &&
    Math.hypot(event.clientX - lastEditorClick.x, event.clientY - lastEditorClick.y) <= 4
  lastEditorClick = {x: event.clientX, y: event.clientY}
  if (editor.isContentEditable && !repeatedClick && !draggedSelection) {
    const point = editorPointFromScreen(event.clientX, event.clientY)
    const selection = getSelection()
    if (point && event.shiftKey && editor.contains(selection.anchorNode)) {
      selection.extend(point.node, point.offset)
    } else if (point && !event.shiftKey) {
      selection.collapse(point.node, point.offset)
    }
    rememberSelection()
  }
  ensureEditorCaret()
  scheduleEditorCaret()
})
editor.addEventListener('input', () => { verticalCaretGoal = null })
document.addEventListener('selectionchange', scheduleEditorCaret)
for (const event of ['input', 'keyup', 'compositionstart', 'compositionend']) editor.addEventListener(event, scheduleEditorCaret)
for (const event of ['focus', 'blur', 'resize']) window.addEventListener(event, scheduleEditorCaret)

const inlineFormats = {
  bold: ['strong', 'strong,b'],
  italic: ['em', 'em,i'],
  underline: ['u', 'u'],
  strikethrough: ['s', 's,strike,del'],
}

// Preserve siblings outside the selection when removing a format or changing a list item.
function isolateChild(child) {
  const parent = child.parentElement
  if (child.previousSibling) {
    const before = parent.cloneNode(false)
    while (parent.firstChild !== child) before.append(parent.firstChild)
    parent.before(before)
  }
  if (child.nextSibling) {
    const after = parent.cloneNode(false)
    while (child.nextSibling) after.append(child.nextSibling)
    parent.after(after)
  }
  return parent
}

function insertEditorBreak(soft) {
  ensureEditorCaret()
  rememberSelection()
  const range = editorSelection
  const before = editor.innerHTML
  range.deleteContents()
  const container = range.startContainer
  const item = (container.nodeType === Node.ELEMENT_NODE ? container : container.parentElement)?.closest('li')
  if (item && !soft) {
    const row = editorRows().find((line) => line.item === item)
    if (row && row.kind !== 'indent' && row.nodes.every((node) => !node.textContent)) {
      changeEditorLists(range, 'outdent')
      saveUndoState(before)
      updateLineNumbers()
      debounceSave()
      return
    }
    const remaining = document.createRange()
    remaining.selectNodeContents(item)
    remaining.setStart(container, range.startOffset)
    const next = document.createElement('li')
    next.append(remaining.extractContents())
    if (!next.hasChildNodes()) next.append(document.createElement('br'))
    if (!item.hasChildNodes()) item.append(document.createElement('br'))
    item.after(next)
    range.selectNodeContents(next)
    range.collapse(true)
  } else {
    const lineBreak = document.createElement('br')
    range.insertNode(lineBreak)
    while (lineBreak.parentElement !== editor && !lineBlocks.has(lineBreak.parentElement.tagName)) {
      isolateChild(lineBreak).replaceWith(lineBreak)
    }
    const remaining = document.createRange()
    remaining.selectNodeContents(lineBreak.parentNode)
    remaining.setStartAfter(lineBreak)
    if (!remaining.toString() && !remaining.cloneContents().querySelector('br')) {
      lineBreak.after(document.createElement('br'))
    }
    range.setStartAfter(lineBreak)
    range.collapse(true)
  }
  selectRange(range)
  state.emptyEditorPlaceholder = false
  saveUndoState(before)
  updateLineNumbers()
  debounceSave()
}

function toggleInlineFormat(range, [tag, selector]) {
  if (range.collapsed) return
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
  const selected = []
  let offset = 0
  let node
  while ((node = walker.nextNode())) {
    const start = node === range.startContainer ? range.startOffset : 0
    const end = node === range.endContainer ? range.endOffset : node.length
    if (end > start && range.intersectsNode(node)) {
      selected.push({node, start, end, offset, formatted: !!node.parentElement.closest(selector)})
    }
    offset += node.length
  }
  if (!selected.length) return
  const remove = selected.every(({formatted}) => formatted)
  for (const segment of selected) {
    if (segment.formatted !== remove) continue
    let text = segment.node
    if (segment.end < text.length) text.splitText(segment.end)
    if (segment.start > 0) text = text.splitText(segment.start)
    if (!remove) {
      const mark = document.createElement(tag)
      text.before(mark)
      mark.append(text)
    } else {
      let child = text
      while (child.parentElement.closest(selector)) {
        const parent = isolateChild(child)
        if (parent.matches(selector)) parent.replaceWith(child)
        else child = parent
      }
    }
  }
  const first = selected[0]
  const last = selected[selected.length - 1]
  selectTextOffsets(first.offset + first.start, last.offset + last.end)
}

const listTag = (node) => node.nodeName === 'UL' || node.nodeName === 'OL'

function appendContainerRows(rows, container, {kind, level, item = null, block = null} = {}) {
  let nodes = []
  let startOffset = 0
  let lineIndex = 0
  let hasBreak = false
  const children = [...container.childNodes]
  const splitLines = children.some((node, index) => node.nodeName === 'BR' && index < children.length - 1)
  const flush = (endOffset, force = false) => {
    if (!force && !nodes.length) return
    rows.push({
      nodes,
      kind,
      level,
      item,
      block: block || (!item && !splitLines ? container : null),
      caretContainer: item || block || container,
      startOffset,
      endOffset,
      lineIndex,
    })
    nodes = []
  }
  for (let index = 0; index < children.length; index++) {
    const child = children[index]
    const finalBreak = child.nodeName === 'BR' && index === children.length - 1
    if (finalBreak) {
      nodes.push(child)
      continue
    }
    if (child.nodeName === 'BR' || (item && listTag(child))) {
      flush(index, child.nodeName === 'BR')
      startOffset = index + 1
      lineIndex++
      if (child.nodeName === 'BR') hasBreak = true
      continue
    }
    nodes.push(child)
  }
  flush(children.length, nodes.length > 0 || (hasBreak && lineIndex > 0) || children.length === 0)
}

function editorRows() {
  const rows = []
  function addList(list, depth = 1) {
    const explicit = /(?:^|\s)list-(bullet|number|indent)(\d+)(?:\s|$)/.exec(list.className)
    const kind = explicit?.[1] || (list.classList.contains('indent') ? 'indent' : list.nodeName === 'OL' ? 'number' : 'bullet')
    const level = explicit ? Number(explicit[2]) : depth
    for (const item of list.children) {
      if (item.nodeName !== 'LI') continue
      appendContainerRows(rows, item, {kind, level, item})
      for (const child of item.children) if (listTag(child)) addList(child, level + 1)
    }
  }
  let inline = []
  let inlineStart = 0
  let inlineLine = 0
  function endInlineRow(endOffset, force = false) {
    if (inline.length || force) {
      rows.push({
        nodes: inline,
        caretContainer: editor,
        startOffset: inlineStart,
        endOffset,
        lineIndex: inlineLine,
        level: 0,
      })
    }
    inline = []
    inlineStart = endOffset
  }
  const children = [...editor.childNodes]
  for (let index = 0; index < children.length; index++) {
    const node = children[index]
    if (listTag(node)) {
      endInlineRow(index)
      addList(node)
      inlineStart = index + 1
    } else if (lineBlocks.has(node.nodeName)) {
      endInlineRow(index)
      appendContainerRows(rows, node, {block: node, level: 0})
      inlineStart = index + 1
    } else {
      if (node.nodeName === 'BR' && index < children.length - 1) {
        endInlineRow(index, true)
        inlineLine++
        inlineStart = index + 1
      } else {
        inline.push(node)
      }
    }
  }
  endInlineRow(children.length, inline.length > 0 || inlineLine > 0)
  return rows.length ? rows : [{nodes: [], level: 0}]
}

function selectedEditorRows(rows, range) {
  const contains = (row, node) => row.nodes.some((content) => content === node || content.contains(node)) ||
    row.block === node || row.item === node || row.caretContainer === node
  if (range.collapsed) {
    const {startContainer, startOffset} = range
    const boundary = rows.find((row) => row.caretContainer === startContainer &&
      startOffset >= row.startOffset && startOffset <= row.endOffset)
    if (boundary) return [boundary]
    if (startContainer === editor) {
      const child = editor.childNodes[startOffset] || editor.lastChild
      return [rows.find((row) => contains(row, child) || row.item?.parentNode === child) || rows.at(-1)]
    }
    return rows.filter((row) => contains(row, startContainer))
  }
  function overlaps(node) {
    if (!range.intersectsNode(node)) return false
    if (node.nodeType === Node.TEXT_NODE) {
      return node.length > 0 && (node !== range.startContainer || range.startOffset < node.length) &&
        (node !== range.endContainer || range.endOffset > 0)
    }
    if (!node.textContent) return true
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
    let text
    while ((text = walker.nextNode())) if (overlaps(text)) return true
    return false
  }
  return rows.filter(({nodes, block, item, caretContainer, startOffset}) => {
    if (nodes.length) return nodes.some(overlaps)
    const boundary = item || block || caretContainer?.childNodes[startOffset]
    return boundary ? range.intersectsNode(boundary) : false
  })
}

function changeEditorLists(range, command) {
  const rows = editorRows()
  const selected = selectedEditorRows(rows, range)
  if (!selected.length) return
  let changed = false
  const indent = command === 'indent' || command === 'outdent'
  const listKind = command === 'insertOrderedList' ? 'number' : 'bullet'
  const remove = !indent && selected.every(({kind}) => kind === listKind)
  for (const row of selected) {
    const level = indent
      ? Math.max(0, Math.min(16, row.level + (command === 'outdent' ? -1 : 1)))
      : remove && row.level === 1 ? 0 : Math.max(1, row.level)
    const kind = level === 0 ? undefined : indent ? row.kind || 'indent' : remove ? 'indent' : listKind
    if (row.kind !== kind || row.level !== level) changed = true
    row.kind = kind
    row.level = level
  }
  if (!changed) return

  const before = document.createRange()
  before.selectNodeContents(editor)
  before.setEnd(range.startContainer, range.startOffset)
  const selectionStart = before.toString().length
  const selectionEnd = selectionStart + range.toString().length
  const emptyCaretRow = range.collapsed && selected[0].nodes.every((node) => !node.textContent) ? selected[0] : null
  const caret = renderEditorRows(rows, emptyCaretRow)
  if (caret) placeCaretAtRowBoundary({block: caret})
  else selectTextOffsets(selectionStart, selectionEnd)
}

function renderEditorRows(rows, caretRow) {
  const output = document.createDocumentFragment()
  let caret
  let list
  for (const entry of rows) {
    const {nodes, block, item, kind, level} = entry
    if (!kind && block) {
      if (entry === caretRow) caret = block
      output.append(block)
      list = null
      continue
    }
    const row = document.createElement(kind ? 'li' : 'div')
    if (entry === caretRow) caret = row
    const lineNodes = [...nodes]
    if (!block && !item && lineNodes[lineNodes.length - 1]?.nodeName === 'BR') lineNodes.pop()
    row.append(...lineNodes)
    if (!row.hasChildNodes()) row.append(document.createElement('br'))
    if (!kind) {
      output.append(row)
      list = null
      continue
    }
    const className = `${kind} list-${kind}${level}`
    if (list?.className !== className) {
      list = document.createElement(kind === 'number' ? 'ol' : 'ul')
      list.className = className
      if (level > 1) list.style.paddingInlineStart = `${2.4 + (level - 1) * 1.5}em`
      output.append(list)
    }
    list.append(row)
  }
  editor.replaceChildren(output)
  return caret
}

function editSelectedLines(duplicate) {
  rememberSelection()
  const range = editorSelection
  if (!range || !editor.contains(range.commonAncestorContainer)) return
  const rows = editorRows()
  const selected = selectedEditorRows(rows, range)
  if (!selected.length) return
  const first = rows.indexOf(selected[0])
  const last = rows.indexOf(selected[selected.length - 1])
  const before = editor.innerHTML
  if (duplicate) {
    const prefix = document.createRange()
    prefix.selectNodeContents(editor)
    prefix.setEnd(range.startContainer, range.startOffset)
    const start = prefix.toString().length
    const end = start + range.toString().length
    const copies = rows.slice(first, last + 1).map(({nodes}) => ({
      nodes: [document.createTextNode(nodes.map((node) => node.textContent).join(''))],
      level: 0,
    }))
    rows.splice(last + 1, 0, ...copies)
    const caret = renderEditorRows(rows, range.collapsed && !selected[0].nodes.some((node) => node.textContent) ? selected[0] : null)
    if (caret) placeCaretAtRowBoundary({block: caret})
    else selectTextOffsets(start, end)
  } else {
    rows.splice(first, last - first + 1)
    if (!rows.length) rows.push({nodes: [], level: 0})
    const atEnd = first >= rows.length
    const caret = renderEditorRows(rows, rows[Math.min(first, rows.length - 1)])
    placeCaretAtRowBoundary({block: caret}, atEnd)
  }
  if (before === editor.innerHTML) return
  state.emptyEditorPlaceholder = false
  saveUndoState(before)
  updateLineNumbers()
  debounceSave()
}

function applyFormat(command) {
  if (editor.contentEditable === 'false' || state.serverEdit) return
  if (command === 'undo' || command === 'redo') {
    const undo = command === 'undo'
    restoreUndoState(undo ? state.undoStack : state.redoStack, undo ? state.redoStack : state.undoStack)
    return
  }
  rememberSelection()
  const range = editorSelection
  if (command === 'clearAuthorship') {
    clearAuthorshipSelection(range)
    return
  }
  if (!range || !editor.contains(range.commonAncestorContainer)) {
    editor.focus()
    return
  }
  editor.focus()
  const before = editor.innerHTML
  if (inlineFormats[command]) toggleInlineFormat(range, inlineFormats[command])
  else changeEditorLists(range, command)
  if (before === editor.innerHTML) return
  saveUndoState(before)
  updateLineNumbers()
  debounceSave()
  return true
}

const clearAuthorshipModal = $('#clear-authorship-modal')
const clearAuthorshipButton = $('[data-command="clearAuthorship"]')

function applyServerEdit(edit, complete = () => {}) {
  if (state.serverEdit || state.readOnlyId || state.composing || !state.padId) return Promise.resolve(null)
  const operation = (async () => {
    try {
      await finishSaving({waitForServerEdit: false})
      setSyncStatus('pending', '本地更改尚未同步…')
      const baseRevision = state.baseRevision
      const before = editor.innerHTML
      const result = await edit()
      if (result.priorRevision > baseRevision) noteRemoteEdit()
      state.baseRevision = result.revisionCount - 1
      state.observedRevision = Math.max(state.observedRevision, state.baseRevision)
      let html = authorAwareHtml(result)
      if (state.pendingRemote?.revision > state.baseRevision) {
        noteRemoteEdit()
        state.baseRevision = state.pendingRemote.revision
        html = state.pendingRemote.html
      }
      state.pendingRemote = null
      replaceEditor(html)
      state.emptyEditorPlaceholder = editor.childNodes.length === 1 && editor.firstChild.nodeName === 'BR'
      updateRevisionSlider(state.baseRevision + 1)
      complete(result, before)
      setSyncStatus('ready', '已同步 · 实时协作已开启')
      return result
    } catch (error) {
      if (!state.dirty && state.pendingRemote?.revision > state.baseRevision) {
        noteRemoteEdit()
        state.baseRevision = state.pendingRemote.revision
        replaceEditor(state.pendingRemote.html)
        state.pendingRemote = null
      }
      setSyncStatus('error', '同步失败：{0}', error.message)
      showAppError(error)
      return null
    }
  })()
  state.serverEdit = operation
  return operation.finally(() => { state.serverEdit = null })
}

function applyAuthorshipEdit(change) {
  return applyServerEdit(() => request(padUrl('/authorship'), {
    method: 'POST',
    body: JSON.stringify({baseRevision: state.baseRevision, ...change, ...identity()}),
  }))
}

function clearAuthorshipSelection(range, confirmWhole = true) {
  let selection
  if (range && !range.collapsed && editor.contains(range.commonAncestorContainer)) {
    const prefix = document.createRange()
    prefix.selectNodeContents(editor)
    prefix.setEnd(range.startContainer, range.startOffset)
    const length = (text) => text.replace(/[\r\n]/g, '').length
    const start = length(prefix.toString())
    const end = start + length(range.toString())
    const text = editor.textContent.replace(/[\r\n]/g, '')
    if (start < end) selection = {start, end, text}
  }
  if (confirmWhole && (!selection || (selection.start === 0 && selection.end === selection.text.length))) {
    setHidden(clearAuthorshipModal, false)
    $('#cancel-clear-authorship').focus()
    return
  }
  void applyAuthorshipEdit({selection}).then(recordAuthorshipEdit)
}

function recordAuthorshipEdit(result) {
  if (result?.authorshipRevision != null) saveUndoState({authorshipRevision: result.authorshipRevision})
}

function closeAuthorshipModal() {
  setHidden(clearAuthorshipModal, true)
  clearAuthorshipButton.focus()
}
$('#cancel-clear-authorship').addEventListener('click', closeAuthorshipModal)
$('#confirm-clear-authorship').addEventListener('click', () => {
  closeAuthorshipModal()
  void applyAuthorshipEdit({}).then(recordAuthorshipEdit)
})

document.addEventListener('selectionchange', rememberSelection)
for (const button of document.querySelectorAll('#pad-toolbar .toolbar-group button')) {
  if (!button.hasAttribute('data-command')) continue
  button.addEventListener('pointerdown', (event) => {
    rememberSelection()
    event.preventDefault()
  })
  button.addEventListener('click', () => applyFormat(button.getAttribute('data-command')))
}

$('#open-history').addEventListener('click', async () => {
  try { await finishSaving() }
  catch (error) { showPadError(error); return }
  try { await openTimeslider() }
  catch (error) { showPadError(error) }
})
revisionSlider.addEventListener('input', () => {
  if (!comparisonPanel.hidden) closeRevisionComparison()
  if (state.timesliderPlayback) stopTimesliderPlayback()
  void loadRevision(Number(revisionSlider.value))
})

let savedRevisions = new Set()
const revisionDiff = globalThis.etherpadRevisionDiff.diffLines
const comparisonPanel = $('#revision-comparison')
const comparisonBaseInput = $('#base-revision')
const comparisonTargetInput = $('#comparison-revision')
const comparisonStatus = $('#revision-comparison-status')
const comparisonRows = $('#revision-diff-rows')
const comparisonLoadMore = $('#revision-diff-load-more')
const comparisonButton = $('#open-revision-comparison')
const comparisonForm = $('#revision-comparison-form')
const comparisonSubmit = comparisonForm.querySelector('button[type=submit]')
const historyPreviewLayout = revisionPreview.parentElement
let comparisonRequest
let currentRevisionDiff = []
let visibleRevisionDiffRows = 200

function renderRevisionComparison() {
  const leftRevision = Number(comparisonBaseInput.value) - 1
  const rightRevision = Number(comparisonTargetInput.value) - 1
  const rows = currentRevisionDiff.slice(0, visibleRevisionDiffRows)
  let leftLine = 0
  let rightLine = 0
  comparisonRows.replaceChildren()

  for (const operation of rows) {
    const row = document.createElement('tr')
    const leftNumber = document.createElement('td')
    const rightNumber = document.createElement('td')
    const change = document.createElement('td')
    const content = document.createElement('td')
    let changeLabel
    if (operation.type === 'equal') {
      leftNumber.textContent = String(++leftLine)
      rightNumber.textContent = String(++rightLine)
      changeLabel = '未更改'
    } else if (operation.type === 'removed') {
      leftNumber.textContent = String(++leftLine)
      rightNumber.textContent = '—'
      changeLabel = '删除'
    } else {
      leftNumber.textContent = '—'
      rightNumber.textContent = String(++rightLine)
      changeLabel = '新增'
    }
    row.classList.add(operation.type)
    uiLanguage.text(change, changeLabel)
    content.textContent = operation.text || uiLanguage.get('空行')
    row.append(leftNumber, rightNumber, change, content)
    comparisonRows.append(row)
  }

  setHidden(comparisonLoadMore, visibleRevisionDiffRows >= currentRevisionDiff.length)
  if (currentRevisionDiff.length && !currentRevisionDiff.some(({type}) => type !== 'equal')) {
    uiLanguage.text(comparisonStatus, '两个版本的文本相同。')
  } else {
    const added = currentRevisionDiff.filter(({type}) => type === 'added').length
    const removed = currentRevisionDiff.filter(({type}) => type === 'removed').length
    uiLanguage.text(comparisonStatus, '修订 {0} 与 {1}：新增 {2} 行，删除 {3} 行。', leftRevision + 1, rightRevision + 1, added, removed)
    if (visibleRevisionDiffRows < currentRevisionDiff.length) {
      uiLanguage.text(comparisonStatus, '剩余 {0} 行可继续加载。', currentRevisionDiff.length - visibleRevisionDiffRows)
    }
  }
}

async function comparePadRevisions(baseRevision, targetRevision) {
  const maximum = Number(revisionSlider.max)
  if (!Number.isSafeInteger(baseRevision) || !Number.isSafeInteger(targetRevision) ||
    baseRevision < 1 || targetRevision < 1 || baseRevision > maximum + 1 || targetRevision > maximum + 1) {
    throw new Error(uiLanguage.get('请选择有效的修订编号。'))
  }
  comparisonRequest?.abort()
  const controller = new AbortController()
  comparisonRequest = controller
  const {signal} = controller
  const padId = state.padId
  comparisonBaseInput.value = String(baseRevision)
  comparisonTargetInput.value = String(targetRevision)
  uiLanguage.text(comparisonStatus, '正在对比修订…')
  comparisonRows.replaceChildren()
  setHidden(comparisonLoadMore, true)
  try {
    const read = (revision) => request(padUrl(`/revisions/${revision - 1}?lines=1`), {signal})
    const baseRequest = read(baseRevision)
    const [base, target] = await Promise.all([baseRequest, baseRevision === targetRevision ? baseRequest : read(targetRevision)])
    if (signal.aborted || state.padId !== padId || comparisonPanel.hidden) throw new DOMException('Comparison cancelled', 'AbortError')
    if (!Array.isArray(base.lines) || !Array.isArray(target.lines)) throw new Error(uiLanguage.get('共享服务需要更新后才能执行此操作。'))
    try {
      currentRevisionDiff = revisionDiff(base.lines, target.lines)
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      throw new Error(uiLanguage.get('两个版本差异较大，请选择更接近的修订。'))
    }
    visibleRevisionDiffRows = 200
    renderRevisionComparison()
    return {
      added: currentRevisionDiff.filter(({type}) => type === 'added').length,
      removed: currentRevisionDiff.filter(({type}) => type === 'removed').length,
      unchanged: currentRevisionDiff.filter(({type}) => type === 'equal').length,
    }
  } finally {
    if (comparisonRequest === controller) comparisonRequest = null
  }
}

function closeRevisionComparison({restoreFocus = false} = {}) {
  comparisonRequest?.abort()
  comparisonRequest = null
  currentRevisionDiff = []
  comparisonRows.replaceChildren()
  setHidden(comparisonLoadMore, true)
  setHidden(comparisonPanel, true)
  setHidden(historyPreviewLayout, false)
  comparisonButton.setAttribute('aria-expanded', 'false')
  if (restoreFocus) comparisonButton.focus()
}

function openRevisionComparison() {
  stopTimesliderPlayback()
  closeRevisionComparison()
  const latest = Number(revisionSlider.value) + 1
  const earliestOther = Math.max(1, latest - 1)
  comparisonBaseInput.max = String(Number(revisionSlider.max) + 1)
  comparisonTargetInput.max = String(Number(revisionSlider.max) + 1)
  comparisonBaseInput.value = String(earliestOther)
  comparisonTargetInput.value = String(latest)
  comparisonSubmit.disabled = false
  currentRevisionDiff = []
  comparisonRows.replaceChildren()
  uiLanguage.text(comparisonStatus, '选择两个修订以查看逐行变化。')
  setHidden(historyPreviewLayout, true)
  setHidden(comparisonPanel, false)
  comparisonButton.setAttribute('aria-expanded', 'true')
  comparisonBaseInput.focus()
}

comparisonButton.addEventListener('click', () => {
  if (comparisonPanel.hidden) openRevisionComparison()
  else closeRevisionComparison({restoreFocus: true})
})
$('#close-revision-comparison').addEventListener('click', () => closeRevisionComparison({restoreFocus: true}))
comparisonForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  try {
    await comparePadRevisions(Number(comparisonBaseInput.value), Number(comparisonTargetInput.value))
  } catch (error) {
    if (error.name !== 'AbortError' && !comparisonPanel.hidden) uiLanguage.text(comparisonStatus, '无法对比修订：{0}', error.message)
  }
})
for (const input of [comparisonBaseInput, comparisonTargetInput]) {
  input.addEventListener('input', () => {
    comparisonRequest?.abort()
    currentRevisionDiff = []
    comparisonRows.replaceChildren()
    setHidden(comparisonLoadMore, true)
    uiLanguage.text(comparisonStatus, '选择两个修订以查看逐行变化。')
    comparisonSubmit.disabled = !comparisonForm.checkValidity()
  })
}
comparisonLoadMore.addEventListener('click', () => {
  visibleRevisionDiffRows += 200
  renderRevisionComparison()
})

const historySettingsKey = 'etherpad.timeslider-settings'
const historyFont = $('#timeslider-font')
const historyLineNumbers = $('#timeslider-line-numbers')
const historyShowLineNumbers = $('#timeslider-line-numbers-toggle')
const historyFollow = $('#timeslider-follow')
const historySpeed = $('#timeslider-speed')
const historyPlay = $('#timeslider-play')
historyFont.replaceChildren(...[...$('#setting-font').options].map((option) => option.cloneNode(true)))
uiLanguage.text(historyFont.options[0], '默认')

function readHistorySettings() {
  try { return JSON.parse(localStorage.getItem(historySettingsKey)) || {} }
  catch { return {} }
}

function applyHistorySettings({font, lineNumbers, follow, speed} = {}) {
  const padView = effectiveViewSettings()
  historyFont.value = font ?? padView.padFontFamily ?? ''
  historyShowLineNumbers.checked = lineNumbers ?? padView.showLineNumbers ?? true
  historyFollow.checked = follow !== false
  updateCheckboxClass(historyShowLineNumbers)
  updateCheckboxClass(historyFollow)
  historySpeed.value = String(speed ?? '100')
  if (!historySpeed.value) historySpeed.value = '100'
  revisionPreview.style.fontFamily = historyFont.value
  setHidden(historyLineNumbers, !historyShowLineNumbers.checked)
}

for (const input of [historyFont, historyShowLineNumbers, historyFollow, historySpeed]) {
  input.addEventListener('change', () => {
    const settings = {
      font: historyFont.value,
      lineNumbers: historyShowLineNumbers.checked,
      follow: historyFollow.checked,
      speed: historySpeed.value,
    }
    localStorage.setItem(historySettingsKey, JSON.stringify(settings))
    applyHistorySettings(settings)
    if (input === historySpeed && state.timesliderPlayback?.waiting) {
      scheduleNextRevision(state.timesliderPlayback)
    }
  })
}

function showTimesliderSettings(visible) {
  if (visible) {
    setHidden(exportPanel, true)
    setHidden(settingsPanel, true)
    setHidden(sharePanel, true)
  }
  setHidden(timesliderSettings, !visible)
  $('#timeslider-open-settings').setAttribute('aria-expanded', String(visible))
}

const historySettingsTrigger = $('#timeslider-open-settings')
function dismissTimesliderSettings() {
  historySettingsTrigger.setAttribute('aria-expanded', 'false')
  dismissPanel(timesliderSettings, historySettingsTrigger)
}
historySettingsTrigger.addEventListener('click', () => {
  if (historySettingsTrigger.getAttribute('aria-expanded') === 'true') dismissTimesliderSettings()
  else showTimesliderSettings(true)
})
$('#timeslider-close-settings').addEventListener('click', dismissTimesliderSettings)

function timesliderUrl(revision, readOnlyId = state.readOnlyId) {
  const query = new URLSearchParams()
  if (!readOnlyId) query.set('pad', state.padId)
  query.set('view', 'timeslider')
  query.set('rev', String(revision))
  return `${readOnlyId ? readOnlyPadPath(readOnlyId) : '/'}#${query}`
}

async function openTimeslider(revision = null, {pushHistory = true} = {}) {
  const controller = state.updatesController
  const navigation = ++state.historyRequest
  closeRevisionComparison()
  const response = await request(padUrl('/timeslider'))
  if (navigation !== state.historyRequest || controller !== state.updatesController) return false
  savedRevisions = new Set(response.savedRevisions)
  state.timesliderRevisions = response.authors
  revisionSlider.min = '0'
  revisionSlider.max = String(Math.max(0, response.revision))
  revisionSlider.value = String(Math.min(revision ?? response.revision, response.revision))
  setHidden($('#pad-toolbar'), true)
  setHidden($('#pad-live-view'), true)
  setHidden(chatToggle, true)
  setHidden(chatPanel, true)
  setHidden(historyPanel, false)
  $('#timeslider-pad-settings').disabled = !!state.readOnlyId
  $('#timeslider-copy-revision').disabled = !!state.readOnlyId
  setHidden(exportPanel, true)
  setHidden(settingsPanel, true)
  setHidden(sharePanel, true)
  setHidden(usersPanel, true)
  showTimesliderSettings(false)
  applyHistorySettings(readHistorySettings())
  state.historyRevision = null
  state.displayedRevision = null
  state.historyText = null
  updateTimesliderMarkers()
  const loaded = await loadRevision(Number(revisionSlider.value))
  if (!loaded || historyPanel.hidden || controller !== state.updatesController) return false
  setWindowTitle(`${state.padId} · Timeslider · Etherpad`)
  const url = timesliderUrl(revisionSlider.value)
  const current = new URLSearchParams(location.hash.slice(1))
  if (pushHistory && current.get('view') !== 'timeslider') {
    history.pushState({etherpadPadId: state.padId, etherpadView: 'timeslider'}, '', desktopPadPath(url))
  } else {
    history.replaceState({etherpadPadId: state.padId, etherpadView: 'timeslider'}, '', desktopPadPath(url))
  }
  return loaded
}

function updateTimesliderMarkers() {
  const markers = $('#timeslider-markers')
  markers.replaceChildren()
  const maximum = Number(revisionSlider.max)
  for (const revision of savedRevisions) {
    const marker = document.createElement('button')
    marker.type = 'button'
    marker.className = 'saved-revision-marker'
    marker.style.left = `${maximum > 0 ? revision / maximum * 100 : 0}%`
    uiLanguage.label(marker, '打开已保存修订 {0}', revision)
    marker.addEventListener('click', () => {
      if (!comparisonPanel.hidden) closeRevisionComparison()
      stopTimesliderPlayback()
      revisionSlider.value = String(revision)
      void loadRevision(revision)
    })
    markers.append(marker)
  }
}

function updatePlaybackButton(playing) {
  historyPlay.textContent = playing ? 'Ⅱ' : '▶'
  uiLanguage.label(historyPlay, playing ? '暂停修订播放' : '播放修订')
}

function stopTimesliderPlayback() {
  const playback = state.timesliderPlayback
  clearTimeout(playback?.waiting?.timer)
  state.timesliderPlayback = null
  updatePlaybackButton(false)
  playback?.complete?.(false)
}

function stepTimeslider(direction) {
  if (!comparisonPanel.hidden) closeRevisionComparison()
  stopTimesliderPlayback()
  const next = Math.min(Number(revisionSlider.max), Math.max(Number(revisionSlider.min), Number(revisionSlider.value) + direction))
  revisionSlider.value = String(next)
  void loadRevision(next)
}

function scheduleNextRevision(playback) {
  const waiting = playback.waiting
  const {revision, displayedAt} = waiting
  const timestamp = state.timesliderRevisions[revision]?.timestamp
  const nextTimestamp = state.timesliderRevisions[revision + 1]?.timestamp
  const gap = Math.max(80, Math.min(1500, (nextTimestamp ?? 0) - (timestamp ?? 0)))
  const interval = playback.interval ?? (historySpeed.value === 'realtime' ? gap : Number(historySpeed.value))
  clearTimeout(waiting.timer)
  waiting.timer = setTimeout(() => {
    playback.waiting = null
    void advanceTimesliderPlayback(playback, revision + 1)
  }, Math.max(0, interval - (performance.now() - displayedAt)))
}

async function advanceTimesliderPlayback(playback, revision) {
  revisionSlider.value = String(revision)
  const loaded = await loadRevision(revision)
  if (state.timesliderPlayback !== playback) return
  if (!loaded || playback.paused || revision >= Number(revisionSlider.max) || revision === playback.end) {
    if (loaded && revision === playback.end) playback.complete(true)
    stopTimesliderPlayback()
    return
  }
  playback.waiting = {revision, displayedAt: performance.now(), timer: null}
  scheduleNextRevision(playback)
}

function playTimeslider() {
  if (!comparisonPanel.hidden) closeRevisionComparison()
  const active = state.timesliderPlayback
  if (active) {
    if (active.waiting) stopTimesliderPlayback()
    else {
      // Reuse the in-flight revision if playback resumes before it finishes loading.
      active.paused = !active.paused
      updatePlaybackButton(!active.paused)
    }
    return
  }
  const last = Number(revisionSlider.max)
  if (last === 0) return
  const current = Number(revisionSlider.value)
  const playback = {paused: false, waiting: null}
  state.timesliderPlayback = playback
  updatePlaybackButton(true)
  void advanceTimesliderPlayback(playback, current === last ? 0 : current + 1)
}

historyPlay.addEventListener('click', playTimeslider)
$('#timeslider-back').addEventListener('click', () => stepTimeslider(-1))
$('#timeslider-forward').addEventListener('click', () => stepTimeslider(1))
function returnToLivePad({updateUrl = true} = {}) {
  stopTimesliderPlayback()
  closeRevisionComparison()
  state.historyRequest++
  showTimesliderSettings(false)
  setHidden(copyRevisionModal, true)
  setHidden(exportPanel, true)
  setHidden(settingsPanel, true)
  setHidden(sharePanel, true)
  setHidden(historyPanel, true)
  setHidden($('#pad-toolbar'), false)
  setHidden($('#pad-live-view'), false)
  setHidden(chatToggle, state.readOnlyId != null || effectiveViewSettings().showChat === false || state.chatAndUsersPinned)
  setHidden(chatPanel, !state.chatOpen || (chatToggle.hidden && !state.chatAndUsersPinned))
  if (!chatPanel.hidden) {
    state.chatUnread = 0
    scrollChatToEnd()
  }
  updateChatToggle()
  setHidden(usersPanel, !state.chatAndUsersPinned && !state.usersOpen)
  state.historyRevision = null
  updateRevisionSlider(state.revisionCount)
  setWindowTitle(`${state.padId} · Etherpad`)
  if (updateUrl) {
    const url = state.readOnlyId ? readOnlyPadPath(state.readOnlyId) : `/#pad=${encodeURIComponent(state.padId)}`
    history.replaceState({etherpadPadId: state.padId, etherpadView: 'live'}, '', desktopPadPath(url))
  }
}
$('#timeslider-return-live').addEventListener('click', () => {
  returnToLivePad()
})
$('#timeslider-show-authors').addEventListener('change', (event) => {
  revisionPreview.classList.toggle('author-colors-off', !event.currentTarget.checked)
})

async function loadRevision(revision) {
  const requestId = ++state.historyRequest
  state.historyRevision = revision
  uiLanguage.text(revisionLabel, '正在加载第 {0} 个版本…', revision + 1)
  try {
    const value = await request(padUrl(`/revisions/${revision}?authors=1`))
    if (requestId !== state.historyRequest) return false
    revisionPreview.innerHTML = authorAwareHtml(value)
    state.displayedRevision = revision
    const lines = value.text.replace(/\n$/, '').split('\n')
    updateLineNumbers(lines.length, historyLineNumbers)
    if (historyFollow.checked && state.historyText) {
      const firstChanged = lines.findIndex((line, index) => line !== state.historyText[index])
      const row = firstChanged >= 0 ? firstChanged : lines.length < state.historyText.length ? lines.length - 1 : -1
      if (row >= 0) {
        requestAnimationFrame(() => {
          if (requestId !== state.historyRequest) return
          const layout = revisionPreview.parentElement
          const target = row * 27
          if (target < layout.scrollTop || target + 64 > layout.scrollTop + layout.clientHeight) layout.scrollTop = target
        })
      }
    }
    state.historyText = lines
    const date = value.timestamp
      ? new Date(value.timestamp).toLocaleString(document.documentElement.lang)
      : uiLanguage.get('修订 {0}', revision + 1)
    $('#timeslider-revision-title').textContent = `${state.padId} · ${date}`
    if (value.author && value.author !== '协作者') $('#timeslider-authors').textContent = value.author
    else uiLanguage.text($('#timeslider-authors'), value.author || '未知作者')
    uiLanguage.text(revisionLabel, '修订 {0} / 共 {1}', revision + 1, Number(revisionSlider.max) + 1)
    if (!historyPanel.hidden && new URLSearchParams(location.hash.slice(1)).get('view') === 'timeslider') {
      history.replaceState({etherpadPadId: state.padId, etherpadView: 'timeslider'}, '', desktopPadPath(timesliderUrl(revision)))
    }
    if (!sharePanel.hidden) renderShareLinks()
    return true
  } catch (error) {
    if (requestId !== state.historyRequest) return false
    uiLanguage.text(revisionLabel, '读取历史版本失败：{0}', error.message)
    return false
  }
}

const copyRevisionModal = $('#copy-revision-modal')
const copyRevisionForm = $('#copy-revision-form')
const copyRevisionName = $('#copy-revision-name')
const copyRevisionError = $('#revision-copy-error')
const copyRevisionSubmit = $('#confirm-copy-revision')
const copyRevisionCancel = $('#cancel-copy-revision')
let revisionToCopy

function suggestedRevisionCopyName(padId, revision) {
  const suffix = `-r${revision + 1}`
  const prefix = padId.slice(0, 64 - suffix.length).replace(/-+$/, '')
  return `${prefix}${suffix}`
}

$('#timeslider-copy-revision').addEventListener('click', () => {
  if (state.readOnlyId) return
  if (state.displayedRevision !== Number(revisionSlider.value)) {
    showPadError(new Error(uiLanguage.get('请等待当前历史修订加载完成。')))
    return
  }
  stopTimesliderPlayback()
  revisionToCopy = state.displayedRevision
  copyRevisionName.value = suggestedRevisionCopyName(state.padId, revisionToCopy)
  uiLanguage.text($('#copy-revision-summary'), '副本将使用修订 {0} 的正文和格式。', revisionToCopy + 1)
  copyRevisionError.textContent = ''
  setHidden(copyRevisionModal, false)
  copyRevisionName.focus()
  copyRevisionName.select()
})

copyRevisionCancel.addEventListener('click', () => {
  if (copyRevisionSubmit.disabled) return
  setHidden(copyRevisionModal, true)
  $('#timeslider-copy-revision').focus()
})

copyRevisionForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (copyRevisionSubmit.disabled || state.readOnlyId) return
  const padId = copyRevisionName.value.trim()
  const controller = state.updatesController
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(padId)) {
    uiLanguage.text(copyRevisionError, 'Pad 名称仅支持 1–64 位字母、数字、下划线和连字符。')
    return
  }
  const revision = revisionToCopy
  copyRevisionSubmit.disabled = true
  copyRevisionCancel.disabled = true
  copyRevisionError.textContent = ''
  try {
    await finishSaving()
    if (state.updatesController !== controller || state.readOnlyId || copyRevisionModal.hidden) return
    const result = await request(padUrl('/copy-revision'), {
      method: 'POST',
      body: JSON.stringify({padId, revision, ...identity()}),
    })
    rememberSharedEditKey(padId, result.editKey)
    rememberPad(padId)
    if (state.updatesController !== controller || copyRevisionModal.hidden) return
    await openPad(padId, {deletionToken: result.deletionToken})
    setHidden(copyRevisionModal, true)
  } catch (error) {
    if (error.status === 409) uiLanguage.text(copyRevisionError, '该名称已被使用，请选择新的 Pad 名称。')
    else uiLanguage.text(copyRevisionError, '创建副本失败：{0}', error.message)
  } finally {
    copyRevisionSubmit.disabled = false
    copyRevisionCancel.disabled = false
  }
})

function restorePadViewFromUrl() {
  if (!state.padId) return
  const route = new URLSearchParams(location.hash.slice(1))
  const currentPad = state.readOnlyId
    ? (remoteServer ? route.get('readonly') === state.readOnlyId : location.pathname === readOnlyPadPath(state.readOnlyId))
    : route.get('pad') === state.padId
  if (!currentPad) return
  if (route.get('view') === 'timeslider') {
    const revision = sharedRevision(route)
    if (historyPanel.hidden) void openTimeslider(revision, {pushHistory: false}).catch(showPadError)
    else if (revision != null) {
      stopTimesliderPlayback()
      revisionSlider.value = String(Math.min(revision, Number(revisionSlider.max)))
      void loadRevision(Number(revisionSlider.value))
    }
  } else if (!historyPanel.hidden) {
    returnToLivePad({updateUrl: false})
  }
}
window.addEventListener('popstate', restorePadViewFromUrl)
window.addEventListener('hashchange', restorePadViewFromUrl)

const exportFormats = {
  html: ['HTML 导出', '.html'],
  text: ['纯文本导出', '.txt'],
  markdown: ['Markdown 导出', '.md'],
  etherpad: ['Etherpad 归档', '.etherpad'],
  pdf: ['PDF 导出', '.pdf', true],
  docx: ['DOCX 导出', '.docx', true],
}

function resetExportRedaction() {
  setHidden(startRedaction, true)
  if (redactionForm.hidden) return
  setHidden(redactionForm, true)
  redactionEmails.checked = true
  redactionMobiles.checked = true
  redactionTerms.value = ''
  exportPreview.textContent = ''
  setHidden(exportPreview, true)
  downloadButton.disabled = false
  uiLanguage.text(downloadButton, '下载文件')
  setHidden(downloadButton, true)
}

function updateRedactedPreview() {
  const current = state.export
  if (current?.redactionSource === undefined) return
  const {text, count} = globalThis.etherpadRedactedExport.redactText(current.redactionSource, {
    emails: redactionEmails.checked,
    mobiles: redactionMobiles.checked,
    terms: redactionTerms.value,
  }, uiLanguage.get('[已脱敏]'))
  current.content = count ? text : null
  exportPreview.textContent = count ? text : ''
  setHidden(exportPreview, !count)
  downloadButton.disabled = !count
  if (count) uiLanguage.text(exportStatus, '已替换 {0} 处。请核对预览。', count)
  else uiLanguage.text(exportStatus, '未找到匹配项。请调整脱敏条件。')
}

startRedaction.addEventListener('click', () => {
  const current = state.export
  if (current?.format !== 'text' || current.redactionSource !== undefined || exportPanel.hidden) return
  current.redactionSource = current.content
  current.filename = current.filename.replace(/\.txt$/, '-redacted.txt')
  uiLanguage.text(exportTitle, '脱敏 TXT 导出')
  uiLanguage.text(downloadButton, '保存脱敏 TXT')
  setHidden(startRedaction, true)
  setHidden(redactionForm, false)
  updateRedactedPreview()
  redactionTerms.focus()
})
redactionForm.addEventListener('input', () => {
  if (state.export?.redactionSource === undefined) return
  state.export.content = null
  exportPreview.textContent = ''
  setHidden(exportPreview, true)
  downloadButton.disabled = true
  uiLanguage.text(exportStatus, '条件已更改。请更新脱敏预览。')
})
redactionForm.addEventListener('submit', (event) => {
  event.preventDefault()
  updateRedactedPreview()
})

async function showExport(format, revision = null) {
  resetExportRedaction()
  showTimesliderSettings(false)
  setHidden(settingsPanel, true)
  setHidden(sharePanel, true)
  const pending = {format}
  state.export = pending
  if (revision == null) await finishSaving()
  if (state.export !== pending) return
  const query = new URLSearchParams()
  if (revision != null) query.set('revision', String(revision))
  if (state.readOnlyId) query.set('readOnlyId', state.readOnlyId)
  const padId = state.padId
  const [title, extension, binary] = exportFormats[format]
  if (binary) {
    uiLanguage.text(exportTitle, title)
    uiLanguage.text(exportStatus, '正在生成文件…')
    setHidden(exportPreview, true)
    setHidden(exportActions, true)
    setHidden(downloadButton, true)
    setHidden(exportPanel, false)
  }
  let response
  try {
    const endpointFormat = format === 'markdown' ? 'html' : format
    response = await request(padUrl(`/export/${endpointFormat}?${query}`), {binary})
    if (format === 'markdown') response = etherpadMarkdown.htmlToMarkdown(response)
  } catch (error) {
    if (state.export !== pending) return
    if (!binary) throw error
    uiLanguage.text(exportStatus, '导出失败：{0}', error.message)
    return
  }
  if (state.export !== pending) return
  state.export = {format, content: response, filename: `${state.readOnlyId || padId}${extension}`}
  uiLanguage.text(exportTitle, title)
  exportStatus.textContent = ''
  if (binary) {
    uiLanguage.text(exportStatus, '文件已生成 · {0} KB', Math.ceil(response.byteLength / 1024))
  } else {
    exportPreview.textContent = format === 'etherpad' && response.length > 32_768 ? `${response.slice(0, 32_768)}…` : response
  }
  setHidden(exportPreview, !!binary)
  setHidden(startRedaction, format !== 'text')
  setHidden(downloadButton, false)
  setHidden(exportActions, true)
  setHidden(exportPanel, false)
}
for (const format of Object.keys(exportFormats)) {
  $(`#export-${format}`).addEventListener('click', () => showExport(format).catch(showPadError))
  $(`#timeslider-export-${format}`).addEventListener('click', () => showExport(format, Number(revisionSlider.value)).catch(showPadError))
}
downloadButton.addEventListener('click', async () => {
  if (!state.export?.filename || state.export.content == null || downloadButton.disabled) return
  const {content, filename, format} = state.export
  if (typeof window.showSaveFilePicker !== 'function') {
    const mime = {html: 'text/html;charset=utf-8', text: 'text/plain;charset=utf-8', markdown: 'text/markdown;charset=utf-8',
      pdf: 'application/pdf', docx: docxMimeType, etherpad: 'application/x-etherpad'}
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([content], {type: mime[format]}))
    link.download = filename
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    uiLanguage.text(exportStatus, '已开始下载 {0}', filename)
    return
  }
  try {
    const file = await showSaveFilePicker({suggestedName: filename})
    const stream = await file.createWritable()
    await stream.write(content)
    await stream.close()
    uiLanguage.text(exportStatus, '已保存 {0}', file.name)
  } catch (error) {
    if (error.name !== 'AbortError') uiLanguage.text(exportStatus, '导出失败：{0}', error.message)
  }
})

let selectedImportFile = null
function selectImportFile(file) {
  selectedImportFile = file
  $('#import-filename').textContent = file?.name || ''
  importFileButton.disabled = !file
}
importFile.addEventListener('click', async () => {
  if (state.readOnlyId) return
  const controller = state.updatesController
  try {
    const [handle] = await showOpenFilePicker({types: [{
      description: uiLanguage.get('导入 HTML、纯文本、Markdown、DOCX 或 Etherpad 归档'),
      accept: {
        'text/html': ['.html', '.htm'], 'text/plain': ['.txt'],
        'text/markdown': ['.md', '.markdown'],
        'application/x-etherpad': ['.etherpad'], [docxMimeType]: ['.docx'],
      },
    }]})
    const file = await handle.getFile()
    if (controller === state.updatesController) selectImportFile(file)
  } catch (error) {
    if (error.name !== 'AbortError') uiLanguage.text(exportStatus, '导入失败：{0}', error.message)
  }
})
const archiveModal = $('#import-archive-modal')
const archiveForm = $('#import-archive-form')
const archiveName = $('#archive-pad-name')
const archiveError = $('#archive-import-error')
const archiveSubmit = archiveForm.querySelector('button[type="submit"]')

function closeArchiveImport() {
  if (archiveSubmit.disabled) return
  setHidden(archiveModal, true)
  importFileButton.focus()
}
$('#cancel-archive-import').addEventListener('click', closeArchiveImport)
archiveForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  const file = selectedImportFile
  if (archiveSubmit.disabled || !file || state.readOnlyId) return
  const name = archiveName.value.trim()
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(name)) {
    uiLanguage.text(archiveError, 'Pad 名称仅支持 1–64 位字母、数字、下划线和连字符。')
    return
  }
  archiveSubmit.disabled = true
  archiveError.textContent = ''
  try {
    await finishSaving()
    const result = await request(`/dopame/api/pads/${encodeURIComponent(name)}/archive`, {
      method: 'POST',
      headers: {'Content-Type': 'application/x-etherpad', 'X-Etherpad-Mapper': authorMapper},
      body: await file.text(),
    })
    rememberSharedEditKey(result.padId, result.editKey)
    await openPad(result.padId, {deletionToken: result.deletionToken})
    setHidden(archiveModal, true)
    selectImportFile(null)
  } catch (error) {
    uiLanguage.text(archiveError, '导入失败：{0}', error.message)
  } finally {
    archiveSubmit.disabled = false
  }
})
importFileButton.addEventListener('click', async () => {
  if (state.readOnlyId) return
  const file = selectedImportFile
  if (!file) return
  if (/\.etherpad$/i.test(file.name)) {
    archiveName.value = ''
    archiveError.textContent = ''
    setHidden(archiveModal, false)
    archiveName.focus()
    return
  }
  const controller = state.updatesController
  importFileButton.disabled = true
  importFile.disabled = true
  editor.contentEditable = 'false'
  try {
    await finishSaving()
    const isDocx = /\.docx$/i.test(file.name) || file.type === docxMimeType
    let options
    if (isDocx) {
      const body = await file.arrayBuffer()
      options = {headers: {'Content-Type': docxMimeType, 'X-Etherpad-Mapper': authorMapper}, body}
    } else {
      if (file.size > 1_000_000) throw new Error(uiLanguage.get('文件超过 1 MB'))
      const isMarkdown = /\.(?:md|markdown)$/i.test(file.name) || file.type === 'text/markdown'
      let content
      if (isMarkdown) {
        try { content = new TextDecoder('utf-8', {fatal: true}).decode(await file.arrayBuffer()) }
        catch { throw new Error(uiLanguage.get('无法读取 Markdown 文件，请确认文件使用 UTF-8 编码。')) }
      } else content = await file.text()
      const format = /\.html?$/i.test(file.name) || file.type === 'text/html' ? 'html' : 'text'
      if (isMarkdown && !content.trim()) throw new Error(uiLanguage.get('Markdown 文件为空。'))
      const imported = isMarkdown ? etherpadMarkdown.markdownToHtml(content) : content
      options = {body: JSON.stringify({content: imported, format: isMarkdown ? 'markdown-html' : format, ...identity()})}
    }
    if (controller !== state.updatesController) return
    const result = await request(padUrl('/import'), {method: 'POST', ...options})
    if (controller !== state.updatesController) return
    const revision = result.revisionCount - 1
    if (revision >= state.baseRevision) {
      replaceEditor(authorAwareHtml(result))
      state.baseRevision = revision
      state.observedRevision = Math.max(state.observedRevision, revision)
      state.pendingRemote = null
      updateRevisionSlider(result.revisionCount)
    }
    uiLanguage.text(exportStatus, '已导入 {0}', file.name)
    selectImportFile(null)
  } catch (error) {
    if (controller === state.updatesController) uiLanguage.text(exportStatus, '导入失败：{0}', error.message)
  } finally {
    if (controller === state.updatesController) {
      editor.contentEditable = 'true'
      importFile.disabled = false
      importFileButton.disabled = !selectedImportFile
    }
  }
})

const padPanels = [
  ['open-import-export', exportPanel, 'close-export'],
  ['open-settings', settingsPanel, 'close-settings', 'timeslider-pad-settings'],
  ['open-share', sharePanel, 'close-share', 'timeslider-open-share'],
  ['open-users', usersPanel, 'close-users'],
]
function dismissPadPanel(panel, buttonId, historyButtonId) {
  if (panel === usersPanel) state.usersOpen = false
  let trigger = $(`#${!historyPanel.hidden && historyButtonId ? historyButtonId : buttonId}`)
  if (panel === exportPanel) {
    if (!historyPanel.hidden) trigger = $(`#timeslider-export-${state.export?.format || 'html'}`)
    resetExportRedaction()
    state.export = null
  }
  dismissPanel(panel, trigger)
}
for (const [buttonId, panel, closeId, historyButtonId] of padPanels) {
  const togglePanel = async () => {
    if (panel.classList.contains('panel-closing') === false && !panel.hidden) {
      dismissPadPanel(panel, buttonId, historyButtonId)
      return
    }
    showTimesliderSettings(false)
    for (const candidate of [exportPanel, settingsPanel, sharePanel, usersPanel]) setHidden(candidate, candidate !== panel)
    if (panel === exportPanel) {
      uiLanguage.text(exportTitle, '导入/导出')
      state.export = null
      exportStatus.textContent = ''
      setHidden(exportActions, false)
      setHidden(exportPreview, true)
      setHidden(downloadButton, true)
    } else if (panel === settingsPanel) {
      try { await loadSettings() } catch (error) { showAppError(error) }
    } else if (panel === sharePanel) {
      try { await loadShare() } catch (error) { showAppError(error) }
    } else if (panel === usersPanel) {
      state.usersOpen = true
      try { await refreshParticipants() } catch (error) { showAppError(error) }
    }
  }
  $(`#${buttonId}`).addEventListener('click', togglePanel)
  if (historyButtonId) $(`#${historyButtonId}`).addEventListener('click', togglePanel)
  $(`#${closeId}`).addEventListener('click', () => dismissPadPanel(panel, buttonId, historyButtonId))
}

function openChat() {
  state.chatOpen = true
  state.chatUnread = 0
  setHidden(chatPanel, false)
  updateChatToggle()
  scrollChatToEnd()
  chatInput.focus()
}
chatToggle.addEventListener('click', () => {
  if (state.chatOpen) dismissChat()
  else openChat()
})
function dismissChat() {
  state.chatOpen = false
  dismissPanel(chatPanel, chatToggle)
  updateChatToggle()
}
$('#close-chat').addEventListener('click', dismissChat)
chatLoadOlder.addEventListener('click', () => {
  if (!state.chatBefore || chatLoadOlder.disabled) return
  chatError.textContent = ''
  void loadChatHistory(state.updatesController, {before: state.chatBefore, limit: 20})
})

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  if (!copyRevisionModal.hidden) {
    event.preventDefault()
    return copyRevisionCancel.click()
  }
  if (!archiveModal.hidden) return closeArchiveImport()
  if (!clearAuthorshipModal.hidden) return closeAuthorshipModal()
  if (!$('#delete-confirm-modal').hidden) return $('#cancel-delete-pad').click()
  if (!$('#deletion-token-modal').hidden || editorPanel.hidden) return
  const active = (panel) => !panel.hidden && !panel.classList.contains('panel-closing')
  const padPanel = padPanels.find(([, panel]) => active(panel) && (panel !== usersPanel || !state.chatAndUsersPinned))
  if (active(timesliderSettings)) dismissTimesliderSettings()
  else if (padPanel) dismissPadPanel(padPanel[1], padPanel[0], padPanel[3])
  else if (!comparisonPanel.hidden && !historyPanel.hidden) closeRevisionComparison({restoreFocus: true})
  else if (state.chatOpen && !state.chatAndUsersPinned && active(chatPanel)) dismissChat()
  else return
  event.preventDefault()
})

async function loadShare() {
  const controller = state.updatesController
  const {readOnlyId} = await request(padUrl('/share'))
  if (controller !== state.updatesController) return
  state.shareReadOnlyId = readOnlyId
  shareReadOnly.disabled = !!state.readOnlyId
  if (state.readOnlyId) shareReadOnly.checked = true
  updateCheckboxClass(shareReadOnly)
  renderShareLinks()
}

function renderShareLinks() {
  if (!state.shareReadOnlyId) return
  const readOnlyId = shareReadOnly.checked ? state.shareReadOnlyId : null
  const revision = historyPanel.hidden ? null : state.historyRevision
  let path = readOnlyId ? readOnlyPadPath(readOnlyId) : `/#pad=${encodeURIComponent(state.padId)}`
  if (revision != null) path = timesliderUrl(revision, readOnlyId)
  const url = sharedLinkUrl(path, readOnlyId)
  const name = readOnlyId ? 'embed_readonly' : 'embed_readwrite'
  shareLink.value = url
  shareEmbed.value = `<iframe name="${name}" src="${url.replaceAll('&', '&amp;')}" width="100%" height="400" frameborder="0"></iframe>`
}

function sharedLinkUrl(path, readOnlyId) {
  const url = new URL(path, sharedServer || location.origin)
  const editKey = sharedServer && !readOnlyId && sharedEditKey(state.padId)
  if (editKey) {
    const route = new URLSearchParams(url.hash.slice(1))
    route.set('edit', editKey)
    url.hash = route.toString()
  }
  return url.href
}

async function copyValue(selector) {
  try {
    await navigator.clipboard.writeText($(selector).value)
    uiLanguage.text(appError, '已复制到剪贴板')
    setHidden(appError, false)
    setTimeout(() => setHidden(appError, true), 1800)
  } catch {
    $(selector).focus()
    $(selector).select()
  }
}

shareReadOnly.addEventListener('change', renderShareLinks)
$('#copy-share-link').addEventListener('click', () => { void copyValue('#share-link') })
$('#copy-share-embed').addEventListener('click', () => { void copyValue('#share-embed') })

$('#copy-deletion-token').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#deletion-token-value').value)
    uiLanguage.text($('#deletion-token-copy-status'), '已复制')
  } catch {
    $('#deletion-token-value').focus()
    $('#deletion-token-value').select()
    uiLanguage.text($('#deletion-token-copy-status'), '请手动选择并复制')
  }
})
$('#deletion-token-ack').addEventListener('click', () => {
  localStorage.setItem(scopedStorageKey(`etherpad.deletion-token-shown.${state.padId}`), '1')
  setHidden($('#deletion-token-modal'), true)
})

$('#delete-pad').addEventListener('click', () => {
  uiLanguage.text($('#delete-confirm-title'), '删除此 Pad？')
  setHidden($('#delete-token-entry-label'), true)
  $('#delete-token-entry').value = ''
  $('#delete-pad-error').textContent = ''
  setHidden($('#delete-confirm-modal'), false)
})
$('#delete-pad-with-token').addEventListener('click', () => {
  uiLanguage.text($('#delete-confirm-title'), '使用删除令牌删除此 Pad？')
  setHidden($('#delete-token-entry-label'), false)
  $('#delete-token-entry').value = state.deletionToken || ''
  $('#delete-pad-error').textContent = ''
  setHidden($('#delete-confirm-modal'), false)
})
$('#cancel-delete-pad').addEventListener('click', () => { setHidden($('#delete-confirm-modal'), true) })
$('#confirm-delete-pad').addEventListener('click', async () => {
  const usingToken = !$('#delete-token-entry-label').hidden
  const token = $('#delete-token-entry').value.trim()
  try {
    await request(padUrl('/delete'), {
      method: usingToken ? 'POST' : 'DELETE',
      body: JSON.stringify({...identity(), ...(usingToken ? {token} : {})}),
    })
    clearInterval(state.presenceTimer)
    state.updatesController?.abort()
    localStorage.setItem(scopedStorageKey('etherpad.recent'), JSON.stringify(recentPads().filter((id) => id !== state.padId)))
    if (sharedServer) localStorage.removeItem(scopedStorageKey(`etherpad.share-edit.${state.padId}`))
    state.padId = null
    setHidden($('#delete-confirm-modal'), true)
    setHidden(editorPanel, true)
    setHidden(homePanel, false)
    uiLanguage.use(readUserSettings().lang)
    renderRecentPads()
    history.replaceState(null, '', desktopPadPath('/'))
  } catch (error) { $('#delete-pad-error').textContent = error.message }
})

async function saveRevisionBookmark(showHistory) {
  try {
    const padId = state.padId
    await finishSaving()
    if (state.padId !== padId || !padId || state.readOnlyId) return
    const revision = state.baseRevision
    const result = await request(padUrl('/saved-revisions'), {
      method: 'POST',
      body: JSON.stringify({revision, ...identity()}),
    })
    if (state.padId !== padId) return
    if (!result.saved) throw new Error(uiLanguage.get('这个修订已经保存'))
    if (showHistory) await openTimeslider(revision)
    else if (!state.dirty && !state.saving) setSyncStatus('ready', '已保存修订')
  } catch (error) { showPadError(error) }
}
$('#save-revision').addEventListener('click', () => { void saveRevisionBookmark(true) })

bindSettingsForm()

$('#chat-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  chatError.textContent = ''
  const draft = chatInput.value
  const text = draft.trim()
  if (!text || chatSubmit.disabled || state.readOnlyId || !state.padId) return
  const controller = state.updatesController
  chatSubmit.disabled = true
  try {
    await request(padUrl('/chat'), {
      method: 'POST',
      body: JSON.stringify({text, sessionId: presenceSessionId, ...identity()}),
    })
    if (controller !== state.updatesController) return
    if (chatInput.value === draft) chatInput.value = ''
    await refreshChat()
  } catch (error) {
    if (controller === state.updatesController) chatError.textContent = error.message
  } finally {
    if (controller === state.updatesController) chatSubmit.disabled = false
  }
})

const openSecondWindow = $('#open-second-window')
if (sharedServer && !remoteServer) setHidden(openSecondWindow, true)

async function openCurrentPadInSecondWindow() {
  const {padId, readOnlyId} = state
  await finishSaving()
  if (!padId || padId !== state.padId || readOnlyId !== state.readOnlyId) throw new Error(uiLanguage.get('无法打开 Pad。'))
  const sharedLink = remoteServer ? sharedLinkUrl(readOnlyId ? readOnlyPadPath(readOnlyId) : `/#pad=${encodeURIComponent(padId)}`, readOnlyId) : null
  const {open} = await import('acde:open')
  await open('etherpad', {kind: 'open-pad', padId, readOnlyId, sharedLink}, {newWindow: true})
}

openSecondWindow.addEventListener('click', async () => {
  try {
    await openCurrentPadInSecondWindow()
  } catch (error) {
    setSyncStatus('error', '请在 Dopame OS 桌面打开第二个窗口。')
    console.warn('Could not open another Etherpad window:', error.message)
  }
})



function recentPads() {
  try {
    const saved = JSON.parse(localStorage.getItem(scopedStorageKey('etherpad.recent')) || '[]')
    return Array.isArray(saved) ? saved.filter((name) => typeof name === 'string') : []
  } catch {
    return []
  }
}

function rememberPad(padId) {
  const previous = recentPads().filter((name) => name !== padId)
  localStorage.setItem(scopedStorageKey('etherpad.recent'), JSON.stringify([padId, ...previous].slice(0, 8)))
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
  setHidden($('#recent-pads'), list.childElementCount === 0)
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

function setSyncStatus(status, message, ...values) {
  uiLanguage.text(syncStatus, message, ...values)
  syncStatus.dataset.state = status
  syncStatus.classList.toggle('is-error', status === 'error')
}

if (location.origin === desktopOrigin) import('acde:window').then(({window: self}) => {
  windowApi = self
  self.on('request', (request) => {
    if (request?.kind === 'open-pad' && typeof request.padId === 'string') {
      const pending = request.sharedLink ? openSharedPad(request.sharedLink) : openPad(request.padId, {readOnlyId: request.readOnlyId || null})
      pending.catch(showPadError)
    }
  })
  self.on('beforeclose', async () => {
    try { await finishSaving() }
    catch (error) { showPadError(error); return false }
    state.updatesController?.abort()
    state.updatesController = null
    await leavePresence()
    return true
  })
}).catch((error) => console.error('Dopame window request bridge unavailable', error))

renderRecentPads()
const initialPath = new URLSearchParams(location.hash.slice(1))
const embeddedPad = document.body.dataset.padId
const initialPad = initialPath.get('pad') || embeddedPad
const initialReadOnlyId = initialPath.get('readonly') || document.body.dataset.readOnlyId || null
if (initialPad) {
  openPad(initialPad, {readOnlyId: initialReadOnlyId, editKey: initialPath.get('edit')})
    .then(() => {
      if (initialPath.get('view') === 'timeslider') {
        void openTimeslider(sharedRevision(initialPath), {pushHistory: false}).catch(showPadError)
      }
    })
    .catch(showPadError)
} else if (remoteServer && initialReadOnlyId) {
  openSharedPad(`${remoteServer}${readOnlyPadPath(initialReadOnlyId)}${location.hash}`).catch(showPadError)
}

function actionFailure(code, message) {
  return {error: {code, message}}
}

function validateActionPadId(padId) {
  return typeof padId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(padId)
}

async function openActionPad(padId, {editable = false} = {}) {
  if (!validateActionPadId(padId)) throw new Error(uiLanguage.get('Pad 名称无效。'))
  if (switchingPads) throw new Error(uiLanguage.get('请等待当前操作完成。'))
  if (state.padId !== padId) await openPad(padId)
  if (state.padId !== padId) throw new Error(uiLanguage.get('无法打开 Pad。'))
  if (editable && state.readOnlyId) throw new Error(uiLanguage.get('此 Pad 只读。'))
  const controller = state.updatesController
  return () => {
    if (switchingPads || controller !== state.updatesController) throw new Error(uiLanguage.get('无法打开 Pad。'))
  }
}

function escapeHtmlText(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

function formatActionPadText(text, {boldFirstLine = false, listType = 'none'} = {}) {
  const list = listType === 'ordered' ? 'ol' : listType === 'unordered' ? 'ul' : null
  const tag = list ? 'li' : 'p'
  const body = text.split(/\r\n?|\n/).map((line, index) => {
    const escaped = escapeHtmlText(line) || '<br>'
    const content = boldFirstLine && index === 0 ? `<strong>${escaped}</strong>` : escaped
    return `<${tag}>${content}</${tag}>`
  }).join('')
  return list ? `<${list}>${body}</${list}>` : body
}

async function createFormattedPadAction(args, call) {
  if (!validateActionPadId(args?.padId) || typeof args?.text !== 'string' ||
    !args.text.trim() || args.text.length > 100_000 ||
    (args.boldFirstLine !== undefined && typeof args.boldFirstLine !== 'boolean') ||
    !['none', 'unordered', 'ordered'].includes(args.listType ?? 'none')) {
    return actionFailure('bad_args', uiLanguage.get('名称、正文或格式选项无效。'))
  }
  if (call.signal.aborted) return actionFailure('cancelled', uiLanguage.get('操作已取消。'))
  try {
    await backendReady
    await finishSaving()
    call.signal.throwIfAborted()
    if (remoteServer && !(await request('/dopame/shared', {signal: call.signal})).formattedPadCreation) {
      return actionFailure('unsupported_server', uiLanguage.get('共享服务需要更新后才能执行此操作。'))
    }
    const initialHtml = formatActionPadText(args.text, args)
    if (initialHtml.length > 1_000_000) return actionFailure('bad_args', uiLanguage.get('文件超过 1 MB'))
    const creation = await request('/dopame/api/pads', {
      method: 'POST',
      body: JSON.stringify({padId: args.padId, initialHtml, ...identity()}),
    })
    rememberSharedEditKey(args.padId, creation.editKey)
    await openPad(args.padId, {deletionToken: creation.deletionToken, editKey: creation.editKey})
    return {ok: true, output: {
      padId: args.padId,
      revision: creation.revisionCount,
      deletionTokenMustBeSaved: !!creation.deletionToken,
    }}
  } catch (error) {
    if (error.status === 409) return actionFailure('pad_exists', uiLanguage.get('该名称已被使用，请选择新的 Pad 名称。'))
    if (call.signal.aborted) return actionFailure('cancelled', uiLanguage.get('操作已取消。'))
    return actionFailure('create_failed', error.message)
  }
}

async function openTimesliderAction(args, call) {
  const {padId, revision, endRevision = revision} = args || {}
  if (!validateActionPadId(padId) || !Number.isSafeInteger(revision) || revision < 1 ||
    !Number.isSafeInteger(endRevision) || endRevision < revision || endRevision - revision > 60) {
    return actionFailure('bad_args', uiLanguage.get('Pad 名称或修订编号无效。'))
  }
  try {
    await backendReady
    const requireCurrentPad = await openActionPad(padId)
    await finishSaving()
    requireCurrentPad()
    call.signal.throwIfAborted()
    const timeline = await request(padUrl('/timeslider'))
    requireCurrentPad()
    if (endRevision > timeline.revision + 1) return actionFailure('revision_not_found', uiLanguage.get('修订编号超出历史范围。'))
    stopTimesliderPlayback()
    if (!await openTimeslider(revision - 1)) return actionFailure('history_failed', revisionLabel.textContent)
    call.signal.throwIfAborted()
    if (endRevision > revision) {
      const completed = await new Promise((complete) => {
        const playback = {paused: false, end: endRevision - 1, interval: 200, complete,
          waiting: {revision: revision - 1, displayedAt: performance.now(), timer: null}}
        state.timesliderPlayback = playback
        updatePlaybackButton(true)
        const cancel = () => { if (state.timesliderPlayback === playback) stopTimesliderPlayback() }
        playback.complete = (success) => {
          call.signal.removeEventListener('abort', cancel)
          complete(success)
        }
        call.signal.addEventListener('abort', cancel, {once: true})
        scheduleNextRevision(playback)
      })
      if (!completed) return actionFailure('playback_interrupted', revisionLabel.textContent)
    }
    return {ok: true, output: {padId, revision: endRevision}}
  } catch (error) {
    return actionFailure('history_failed', error.message)
  }
}

async function compareRevisionsAction(args, call) {
  if (!validateActionPadId(args?.padId) ||
    !Number.isSafeInteger(args?.baseRevision) || args.baseRevision < 1 ||
    !Number.isSafeInteger(args?.comparisonRevision) || args.comparisonRevision < 1) {
    return actionFailure('bad_args', uiLanguage.get('Pad 名称或修订编号无效。'))
  }
  try {
    await backendReady
    const requireCurrentPad = await openActionPad(args.padId)
    await finishSaving()
    requireCurrentPad()
    const timeline = await request(padUrl('/timeslider'))
    requireCurrentPad()
    if (Math.max(args.baseRevision, args.comparisonRevision) > timeline.revision + 1) {
      return actionFailure('revision_not_found', uiLanguage.get('修订编号超出历史范围。'))
    }
    if (call.signal.aborted) return actionFailure('cancelled', uiLanguage.get('操作已取消。'))
    if (!await openTimeslider(args.comparisonRevision - 1)) return actionFailure('history_failed', revisionLabel.textContent)
    call.signal.throwIfAborted()
    openRevisionComparison()
    const counts = await comparePadRevisions(args.baseRevision, args.comparisonRevision)
    return {ok: true, output: {
      padId: args.padId,
      baseRevision: args.baseRevision,
      comparisonRevision: args.comparisonRevision,
      ...counts,
    }}
  } catch (error) {
    return actionFailure('comparison_failed', error.message)
  }
}

async function exportPadAction(args, call) {
  if (!validateActionPadId(args?.padId) || !['html', 'text'].includes(args?.format) ||
    (args.revision !== undefined && (!Number.isSafeInteger(args.revision) || args.revision < 1))) {
    return actionFailure('bad_args', uiLanguage.get('Pad 名称、导出格式或修订编号无效。'))
  }
  try {
    await backendReady
    const requireCurrentPad = await openActionPad(args.padId)
    if (args.revision === undefined) await finishSaving()
    requireCurrentPad()
    if (call.signal.aborted) return actionFailure('cancelled', uiLanguage.get('操作已取消。'))
    const revision = args.revision === undefined ? null : args.revision - 1
    const query = new URLSearchParams()
    if (revision !== null) query.set('revision', String(revision))
    if (state.readOnlyId) query.set('readOnlyId', state.readOnlyId)
    const content = await request(padUrl(`/export/${args.format}?${query}`), {signal: call.signal})
    call.signal.throwIfAborted()
    call.progress(0.8, uiLanguage.get('正在保存导出文件…'))
    const {fs} = await import('acde:fs')
    call.signal.throwIfAborted()
    const filename = `etherpad-${args.padId}-${revision === null ? 'latest' : `r${args.revision}`}-${Date.now()}.${args.format === 'html' ? 'html' : 'txt'}`
    await fs.writeFile('downloads', filename, content, {create: 'new'})
    return {ok: true, output: {
      filename,
      location: `Downloads/${filename}`,
      revision: args.revision ?? null,
    }}
  } catch (error) {
    return actionFailure('export_failed', error.message)
  }
}

async function sendPadChatAction(args, call) {
  const text = typeof args?.text === 'string' ? args.text.trim() : ''
  if (!validateActionPadId(args?.padId) || !text || text.length > 4000) {
    return actionFailure('bad_args', uiLanguage.get('Pad 名称或聊天消息无效。'))
  }
  try {
    await backendReady
    const requireCurrentPad = await openActionPad(args.padId, {editable: true})
    requireCurrentPad()
    if (call.signal.aborted) return actionFailure('cancelled', uiLanguage.get('操作已取消。'))
    await request(padUrl('/chat'), {
      method: 'POST',
      body: JSON.stringify({text, sessionId: presenceSessionId, ...identity()}),
    })
    await refreshChat()
    return {ok: true, output: {padId: args.padId, text}}
  } catch (error) {
    return actionFailure('chat_failed', error.message)
  }
}

async function openPadInNewWindowAction(args, call) {
  if (!validateActionPadId(args?.padId)) return actionFailure('bad_args', uiLanguage.get('Pad 名称无效。'))
  try {
    await backendReady
    const requireCurrentPad = await openActionPad(args.padId)
    requireCurrentPad()
    if (call.signal.aborted) return actionFailure('cancelled', uiLanguage.get('操作已取消。'))
    await openCurrentPadInSecondWindow()
    return {ok: true, output: {padId: args.padId, opened: true}}
  } catch (error) {
    return actionFailure('open_window_failed', error.message)
  }
}

if (location.origin === desktopOrigin) import('acde:actions').then(({actions}) => {
  let actionRunning = false
  for (const [name, handler] of Object.entries({
    create_formatted_pad: createFormattedPadAction,
    play_pad_history: openTimesliderAction,
    compare_pad_revisions: compareRevisionsAction,
    export_pad: exportPadAction,
    send_pad_chat_message: sendPadChatAction,
    open_pad_in_second_window: openPadInNewWindowAction,
  })) {
    actions.handle(name, async (args, call) => {
      if (actionRunning) return actionFailure('busy', uiLanguage.get('请等待当前操作完成。'))
      actionRunning = true
      try {
        return await handler(args, call)
      } finally {
        actionRunning = false
      }
    })
  }
}).catch((error) => console.error('Dopame Actions bridge unavailable', error))
