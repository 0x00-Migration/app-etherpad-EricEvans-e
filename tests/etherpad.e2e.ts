import {expect, test} from 'acdev/test'
import type {AppWindow} from 'acdev/test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'

async function acknowledgePadToken(window: AppWindow) {
  await window.getByRole('button', {name: '我已保存'}).focus()
  await window.keyboard.press('Enter')
  await expect(window.locator('#deletion-token-modal')).toBeHidden()
}

async function waitUntilPadCanBeCreated(window: AppWindow) {
  const createButton = window.getByRole('button', {name: '新建 Pad', exact: true})
  await expect.poll(() => createButton.evaluate(async (button) => {
    if ((button as HTMLButtonElement).disabled) return false
    const response = await fetch('/health', {signal: AbortSignal.timeout(5000)}).catch(() => null)
    return response?.ok === true
  }), {timeout: 150000}).toBe(true)
}

test('keeps settings editable and saves the latest changes after rapid toggles', async ({app}) => {
  const window = app!
  const padId = 'settings-toggle-qa'
  const panel = window.locator('#settings-panel')
  const userColors = window.locator('#setting-author-colors')
  const padColors = window.locator('#pad-setting-author-colors')
  const padLines = window.locator('#pad-setting-line-numbers')
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  await window.getByLabel('Pad 名称').fill(padId)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  const tokenField = window.locator('#deletion-token-value')
  await expect(tokenField).toBeVisible()
  const deletionToken = await tokenField.evaluate((element) => (element as HTMLInputElement).value)
  await acknowledgePadToken(window)
  await window.getByRole('button', {name: '设置'}).click()
  await expect(panel).toHaveCSS('transform', 'none')
  await expect(padColors).toBeEnabled()

  await panel.evaluate((_panel, id) => {
    const path = `/dopame/api/pads/${id}/settings`
    const originalFetch = window.fetch.bind(window)
    const tracking = document.createElement('div')
    tracking.id = 'settings-test-tracking'
    tracking.hidden = true
    document.body.append(tracking)
    let activeWrites = 0
    window.fetch = async (input, options) => {
      if (new URL(String(input), location.href).pathname !== path) return originalFetch(input, options)
      if (options?.method !== 'PUT') {
        const response = await originalFetch(input, options)
        tracking.dataset.read = 'true'
        return response
      }
      activeWrites++
      tracking.dataset.maxWrites = String(Math.max(activeWrites, Number(tracking.dataset.maxWrites || 0)))
      try {
        const response = await originalFetch(input, options)
        if (tracking.dataset.hold === 'true') {
          tracking.dataset.held = 'true'
          while (tracking.dataset.hold === 'true') await new Promise((resolve) => setTimeout(resolve, 20))
        }
        tracking.dataset.saved = 'true'
        return response
      } finally { activeWrites-- }
    }
  }, padId)
  const tracker = window.locator('#settings-test-tracking')
  await expect(tracker).toHaveAttribute('data-read', 'true', {timeout: 10000})

  await padColors.click()
  await expect(tracker).toHaveAttribute('data-saved', 'true')
  await expect(padColors).toBeEnabled()
  await expect(padColors).not.toBeChecked()
  await userColors.click()
  await expect(window.locator('#editor')).toHaveClass(/author-colors-off/)
  await userColors.click()
  await expect(window.locator('#editor')).not.toHaveClass(/author-colors-off/)

  await tracker.evaluate((element) => element.setAttribute('data-hold', 'true'))
  await padColors.click()
  await expect(tracker).toHaveAttribute('data-held', 'true')
  await padColors.click()
  await padLines.click()
  await expect(padColors).not.toBeChecked()
  await expect(padLines).not.toBeChecked()
  await tracker.evaluate((element) => element.removeAttribute('data-hold'))
  const savedView = () => panel.evaluate(async (_panel, id) => {
    const response = await fetch(`/dopame/api/pads/${id}/settings`)
    const {options: {view}} = await response.json()
    return [view.showAuthorColors, view.showLineNumbers]
  }, padId)
  await expect.poll(savedView).toEqual([false, false])
  await expect(tracker).toHaveAttribute('data-max-writes', '1')
  await window.getByRole('button', {name: '关闭设置'}).click()
  await window.getByRole('button', {name: '设置'}).click()
  await expect(padColors).toBeEnabled()
  await expect(padColors).not.toBeChecked()
  await expect(padLines).not.toBeChecked()
  await expect(padColors).not.toHaveClass(/is-checked/)
  await expect(padLines).not.toHaveClass(/is-checked/)

  await window.getByRole('button', {name: '关闭设置'}).click()
  await window.getByRole('button', {name: '返回首页'}).click()
  await window.getByRole('button', {name: padId, exact: true}).click()
  await window.getByRole('button', {name: '设置'}).click()
  await expect(panel).toHaveCSS('transform', 'none')
  await window.getByRole('button', {name: '使用删除令牌删除 Pad'}).click()
  await expect(window.locator('#delete-token-entry')).toHaveValue('')
  await window.getByRole('button', {name: '确认删除'}).click()
  await expect(window.locator('#delete-pad-error')).toContainText('deletion token is invalid')
  await window.locator('#delete-token-entry').fill(deletionToken)
  await window.getByRole('button', {name: '确认删除'}).click()
  await expect(window.locator('#home-panel')).toBeVisible()
  await expect(window.getByRole('button', {name: padId, exact: true})).toHaveCount(0)
})

test('selects and replaces part of the Pad name with the mouse', async ({app}) => {
  const window = app!
  const field = window.getByLabel('Pad 名称')
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  await expect(window.locator('style.etherpad-app-styles-runtime')).toHaveCount(1)
  await field.fill('alpha-bravo-charlie')
  const points = await field.evaluate((element) => {
    const input = element as HTMLInputElement
    const rect = input.getBoundingClientRect()
    const style = getComputedStyle(input)
    const context = document.createElement('canvas').getContext('2d')!
    context.font = style.font
    const left = rect.left + input.clientLeft + parseFloat(style.paddingLeft)
    const point = (index: number) => ({
      x: left + context.measureText(input.value.slice(0, index)).width,
      y: rect.top + rect.height / 2,
    })
    return {start: point(6), end: point(11)}
  })
  const selection = () => field.evaluate((element) => {
    const input = element as HTMLInputElement
    return [input.selectionStart, input.selectionEnd, input.selectionDirection]
  })
  await window.mouse.click(points.start.x, points.start.y)
  await expect.poll(selection).toEqual([6, 6, 'none'])

  for (const [start, end, direction] of [
    [points.start, points.end, 'forward'],
    [points.end, points.start, 'backward'],
  ] as const) {
    await window.mouse.move(start.x, start.y)
    await window.mouse.down()
    await window.mouse.move(end.x, end.y, {steps: 6})
    await window.mouse.up()
    await expect.poll(selection).toEqual([6, 11, direction])
  }
  await window.keyboard.type('delta')
  await expect(field).toHaveValue('alpha-delta-charlie')
  await window.keyboard.press('Enter')
  await expect(window.getByRole('heading', {name: 'alpha-delta-charlie'})).toBeVisible()
})

test('creates, formats, replays and exports a pad', {timeout: 180000}, async ({app, acde, home}) => {
  const window = app!
  const padId = `e2e-${Date.now().toString(36)}`
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  await expect(window.locator('style.etherpad-app-styles-runtime')).toHaveCount(1)
  const stylesheetState = await window.locator('body').evaluate((body) => ({
    sourceStyles: body.ownerDocument.getElementsByClassName('etherpad-app-styles').length,
    runtimeStyles: body.ownerDocument.getElementsByClassName('etherpad-app-styles-runtime').length,
  }))
  assert.deepEqual(stylesheetState, {sourceStyles: 0, runtimeStyles: 1})
  const iconFont = await window.locator('body').evaluate(async () => {
    const response = await fetch('/etherpad-icons.woff2')
    return {status: response.status, size: (await response.arrayBuffer()).byteLength}
  })
  assert.equal(iconFont.status, 200)
  assert.ok(iconFont.size > 0)
  await window.locator('body').evaluate(() => {
    const innerText = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'innerText')!
    Object.defineProperty(HTMLElement.prototype, 'innerText', {
      ...innerText,
      get() {
        if (this.id === 'editor' || this.id === 'revision-preview') {
          throw new Error('Etherpad line numbers must not require layout')
        }
        return innerText.get!.call(this)
      },
    })
    const originalFetch = window.fetch.bind(window)
    const counters = window as Window & {etherpadHistoryActiveRequests: number, etherpadHistoryMaxActiveRequests: number}
    counters.etherpadHistoryActiveRequests = 0
    counters.etherpadHistoryMaxActiveRequests = 0
    window.fetch = async (...args) => {
      const url = new URL(args[0].toString(), location.href)
      if (!/\/dopame\/api\/pads\/[^/]+\/revisions\/\d+$/.test(url.pathname)) return originalFetch(...args)
      counters.etherpadHistoryActiveRequests++
      counters.etherpadHistoryMaxActiveRequests = Math.max(
        counters.etherpadHistoryMaxActiveRequests,
        counters.etherpadHistoryActiveRequests,
      )
      await new Promise((resolve) => setTimeout(resolve, 350))
      try { return await originalFetch(...args) }
      finally { counters.etherpadHistoryActiveRequests-- }
    }
  })
  await window.getByLabel('Pad 名称').fill(padId)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await expect(window.getByRole('heading', {name: padId})).toBeVisible()
  await expect(window.getByRole('heading', {name: '保存 Pad 删除令牌'})).toBeVisible()
  await acknowledgePadToken(window)
  const editor = window.locator('#editor')
  for (const name of ['下划线', '删除线', '有序列表', '减少缩进', '撤销', '重做', '清除作者颜色', '打开历史版本', '保存修订', '设置', '分享', '参与者', '导入/导出']) {
    await expect(window.getByRole('button', {name})).toBeVisible()
  }
  await expect(window.locator('#line-numbers li').first()).toHaveText('1')
  await expect(window.getByRole('button', {name: '打开聊天'})).toBeVisible()
  await expect(window.locator('#chat-panel')).toBeHidden()

  await editor.click()
  await window.keyboard.type('First revision')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await expect(window.locator('#revision-slider')).toHaveAttribute('max', '1')
  await expect(editor).toHaveText('First revision')

  await window.route(`/dopame/api/pads/${encodeURIComponent(padId)}`, {abort: true}, {method: 'PUT', times: 1})
  await editor.click()
  await window.keyboard.type(' retry')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await expect(window.locator('#revision-slider')).toHaveAttribute('max', '2')
  await expect(editor).toHaveText('First revision retry')

  await editor.evaluate((area) => {
    const selection = getSelection()!
    const range = document.createRange()
    range.selectNodeContents(area)
    selection.removeAllRanges()
    selection.addRange(range)
  })
  await window.getByRole('button', {name: '加粗'}).click()
  await expect(editor.locator('strong')).toHaveText('First revision retry')
  await editor.evaluate((area) => {
    const selection = getSelection()!
    const range = document.createRange()
    range.selectNodeContents(area)
    selection.removeAllRanges()
    selection.addRange(range)
  })
  await window.getByRole('button', {name: '无序列表'}).click()
  await expect(editor.locator('ul li')).toContainText('First revision retry')
  await expect(window.locator('#line-numbers li')).toHaveCount(1)
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')

  await window.getByRole('button', {name: '撤销'}).click()
  await expect(editor.locator('ul')).toHaveCount(0)
  await expect(editor.locator('strong')).toHaveText('First revision retry')
  await window.getByRole('button', {name: '重做'}).click()
  await expect(editor.locator('ul li strong')).toHaveText('First revision retry')

  await window.getByRole('button', {name: /聊天/}).click()
  await expect(window.locator('#chat-panel')).toBeVisible()
  await expect(window.locator('#chat-panel')).toHaveCSS('animation-duration', '0.3s')
  await expect(window.locator('#chat-panel')).toHaveCSS('transform', 'none')
  await window.locator('#chat-panel').evaluate((panel) => {
    panel.addEventListener('animationstart', (event) => {
      if (event.animationName === 'panel-exit') panel.setAttribute('data-test-close-animated', 'true')
    })
  })
  await window.getByRole('button', {name: '收起聊天'}).click()
  await expect(window.locator('#chat-panel')).toHaveAttribute('data-test-close-animated', 'true')
  await expect(window.locator('#chat-panel')).toBeHidden()

  await window.getByRole('button', {name: '保存修订'}).click()
  await expect(window.locator('#timeslider-return-live')).toBeVisible()
  const slider = window.locator('#revision-slider')
  await expect(window.locator('#revision-preview')).toContainText('First revision')
  await expect(window.locator('#revision-label')).toHaveText(/修订 \d+ \/ 共 \d+/)
  await expect(window.locator('#revision-preview style')).toHaveCount(0)
  const authorMark = window.locator('#revision-preview .author-mark').first()
  await expect(authorMark).toBeVisible()
  await expect(authorMark).toHaveAttribute('style', /--author-color:/)
  await window.locator('#timeslider-show-authors').uncheck()
  await expect(authorMark).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await window.locator('#timeslider-show-authors').check()
  await slider.focus()
  await slider.evaluate((control) => {
    const slider = control as HTMLInputElement
    slider.value = slider.min
    slider.dispatchEvent(new Event('input', {bubbles: true}))
  })
  await expect(window.locator('#revision-preview')).not.toContainText('First revision')
  await expect.poll(async () => window.locator('body').evaluate((body) => (body.ownerDocument.defaultView as Window & {etherpadHistoryActiveRequests: number}).etherpadHistoryActiveRequests)).toBe(0)
  await expect(window.locator('#timeslider-play')).toBeVisible()
  await window.getByRole('button', {name: '历史回放设置'}).click()
  await window.locator('#timeslider-line-numbers-toggle').uncheck()
  await expect(window.locator('#timeslider-line-numbers')).toBeHidden()
  await window.locator('#timeslider-line-numbers-toggle').check()
  await expect(window.locator('#timeslider-line-numbers')).toBeVisible()
  await window.locator('#timeslider-font').selectOption('RobotoMono')
  await expect(window.locator('#revision-preview')).toHaveCSS('font-family', 'RobotoMono')
  const fontSize = await window.locator('#revision-preview').evaluate(async () => {
    const response = await fetch('/editor-fonts/RobotoMono-Regular.ttf')
    return response.ok ? (await response.arrayBuffer()).byteLength : 0
  })
  assert.ok(fontSize > 0)
  await window.getByRole('button', {name: '关闭历史回放设置'}).click()
  await window.locator('#timeslider-speed').selectOption('1000')
  await window.getByRole('button', {name: '播放修订'}).click()
  await expect(window.getByRole('button', {name: '暂停修订播放'})).toBeVisible()
  const lastRevision = Number(await slider.evaluate((control) => (control as HTMLInputElement).max))
  await expect.poll(async () => slider.evaluate((control) => Number((control as HTMLInputElement).value)), {timeout: 30000}).toBe(lastRevision)
  await expect.poll(async () => window.locator('body').evaluate((body) => (body.ownerDocument.defaultView as Window & {etherpadHistoryActiveRequests: number}).etherpadHistoryActiveRequests)).toBe(0)
  const maxConcurrentHistoryRequests = await window.locator('body').evaluate((body) => (body.ownerDocument.defaultView as Window & {etherpadHistoryMaxActiveRequests: number}).etherpadHistoryMaxActiveRequests)
  assert.equal(maxConcurrentHistoryRequests, 1)
  await expect(window.getByRole('button', {name: '播放修订'})).toBeVisible()
  await window.getByRole('button', {name: '导出此修订纯文本'}).click()
  await expect(window.locator('#export-preview')).toContainText('* First revision retry')
  await window.getByRole('button', {name: '关闭导入导出'}).click()
  await window.getByRole('button', {name: '播放修订'}).click()
  await expect(window.locator('#revision-label')).toHaveText(`修订 1 / 共 ${lastRevision + 1}`)
  await window.getByRole('button', {name: '暂停修订播放'}).click()
  await window.getByRole('button', {name: '返回实时 Pad'}).click()
  await expect(window.locator('#editor')).toBeVisible()

  await window.getByRole('button', {name: '导入/导出'}).click()
  for (const [label, extension, pattern] of [
    ['导出 HTML', 'html', /First revision retry/],
    ['导出纯文本', 'txt', /First revision/],
  ] as const) {
    await expect(window.locator('#export-panel')).toHaveCSS('transform', 'none')
    await window.getByRole('button', {name: label}).click()
    const preview = window.locator('#export-preview')
    const expectedText = label === '导出 HTML' ? 'First revision retry' : 'First revision'
    await expect(preview).toBeVisible()
    await expect.poll(() => preview.evaluate((element, text) => element.textContent?.includes(text), expectedText)).toBe(true)
    if (label === '导出 HTML') {
      await expect.poll(() => preview.evaluate((element) => element.textContent?.includes('<strong>'))).toBe(true)
    }
    const target = join(home, `${padId}.${extension}`)
    await expect(window.locator('#export-panel')).toHaveCSS('transform', 'none')
    await acde.chooseSaveFile(target)
    await window.getByRole('button', {name: '下载文件'}).click()
    await expect.poll(async () => readFile(target, 'utf8').catch(() => '')).toMatch(pattern)
    if (label === '导出 HTML') {
      await expect.poll(async () => readFile(target, 'utf8').catch(() => '')).toMatch(/<strong>[\s\S]*?First revision retry[\s\S]*?<\/strong>/)
      const html = await readFile(target, 'utf8')
      assert.match(html, /^<!doctype html>/i)
      assert.match(html, /<meta charset="utf-8"/i)
      assert.match(html, /<title>e2e-[^<]+<\/title>/)
    }
    await window.locator('#close-export').click()
    if (label === '导出 HTML') await window.getByRole('button', {name: '导入/导出'}).click()
  }

  const officeDocx = join(home, `${padId}.docx`)
  await window.getByRole('button', {name: '导入/导出'}).click()
  await expect(window.locator('#export-panel')).toHaveCSS('transform', 'none')
  await window.getByRole('button', {name: '导出 DOCX'}).click()
  await expect(window.getByRole('button', {name: '下载文件'})).toBeVisible({timeout: 30000})
  await expect(window.locator('#export-panel')).toHaveCSS('transform', 'none')
  await acde.chooseSaveFile(officeDocx)
  await window.getByRole('button', {name: '下载文件'}).click()
  await expect.poll(async () => (await readFile(officeDocx).catch(() => Buffer.alloc(0))).subarray(0, 4).toString('hex')).toBe('504b0304')
  await window.getByRole('button', {name: '关闭导入导出'}).click()

  await window.getByRole('button', {name: '打开历史版本'}).click()
  await window.locator('#revision-slider').focus()
  await window.keyboard.press('Home')
  await window.keyboard.press('Right')
  await expect(window.locator('#revision-preview')).toHaveText('First revision')
  const officePdf = join(home, `${padId}-revision.pdf`)
  await window.getByRole('button', {name: '导出此修订 PDF'}).click()
  await expect(window.getByRole('button', {name: '下载文件'})).toBeVisible({timeout: 30000})
  await expect(window.locator('#export-panel')).toHaveCSS('transform', 'none')
  await acde.chooseSaveFile(officePdf)
  await window.getByRole('button', {name: '下载文件'}).click()
  await expect.poll(async () => (await readFile(officePdf, 'latin1').catch(() => '')).trimEnd()).toMatch(/^%PDF-[\s\S]+%%EOF$/)
  await window.getByRole('button', {name: '返回实时 Pad'}).click()
  await expect(editor).toBeVisible()

  const collaboration = await editor.evaluate(async (editor, {padId, revisionCount}) => {
    const identity = {mapper: `e2e-collaborator-${padId}`, name: 'E2E collaborator'}
    let baseRevision = revisionCount - 1
    const latencies: number[] = []

    for (let index = 1; index <= 5; index++) {
      const marker = `Remote revision ${index}`
      const started = performance.now()
      const visible = new Promise<number>((resolve, reject) => {
        const observer = new MutationObserver(() => {
          if (editor.textContent?.includes(marker)) {
            observer.disconnect()
            clearTimeout(timeout)
            resolve(performance.now() - started)
          }
        })
        const timeout = setTimeout(() => {
          observer.disconnect()
          reject(new Error(`Timed out waiting for ${marker}`))
        }, 5000)
        observer.observe(editor, {childList: true, subtree: true, characterData: true})
      })

      const response = await fetch(`/dopame/api/pads/${encodeURIComponent(padId)}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({html: `<p>${marker}</p>`, baseRevision, ...identity}),
      })
      if (!response.ok) throw new Error(`Remote edit failed with HTTP ${response.status}`)
      const result = await response.json()
      baseRevision = result.revisionCount - 1
      latencies.push(await visible)
    }

    const chatText = 'Remote chat message'
    const chatList = document.querySelector('#chat-messages')!
    const started = performance.now()
    const chatVisible = new Promise<number>((resolve, reject) => {
      const observer = new MutationObserver(() => {
        if (chatList.textContent?.includes(chatText)) {
          observer.disconnect()
          clearTimeout(timeout)
          resolve(performance.now() - started)
        }
      })
      const timeout = setTimeout(() => {
        observer.disconnect()
        reject(new Error('Timed out waiting for the remote chat message'))
      }, 5000)
      observer.observe(chatList, {childList: true, subtree: true, characterData: true})
    })
    const chatResponse = await fetch(`/dopame/api/pads/${encodeURIComponent(padId)}/chat`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({text: chatText, ...identity}),
    })
    if (!chatResponse.ok) throw new Error(`Remote chat failed with HTTP ${chatResponse.status}`)

    return {latencies, chatLatency: await chatVisible}
  }, {padId, revisionCount: Number(await window.locator('#revision-slider').evaluate((slider) => (slider as HTMLInputElement).max)) + 1})

  assert.ok(Math.max(...collaboration.latencies) < 400, `Remote edit latency exceeded 400 ms: ${collaboration.latencies.join(', ')}`)
  assert.ok(collaboration.chatLatency < 400, `Remote chat latency exceeded 400 ms: ${collaboration.chatLatency}`)

  const concurrentEdits = await editor.evaluate(async (area, {padId, baseText}) => new Promise<string>((resolve, reject) => {
    const localText = 'Local concurrent edit'
    const remoteText = 'Remote concurrent edit'
    const originalFetch = window.fetch.bind(window)
    let intercepted = false
    const observer = new MutationObserver(() => {
      const text = area.textContent || ''
      if (text.includes(localText) && text.includes(remoteText)) {
        observer.disconnect()
        clearTimeout(timeout)
        window.fetch = originalFetch
        resolve(text)
      }
    })
    const timeout = setTimeout(() => {
      observer.disconnect()
      window.fetch = originalFetch
      reject(new Error('Concurrent edits were not both shown in the editor'))
    }, 5000)
    observer.observe(area, {childList: true, subtree: true, characterData: true})

    window.fetch = async (input, init = {}) => {
      const pathname = new URL(input.toString(), location.href).pathname
      if (!intercepted && init.method === 'PUT' && pathname === `/dopame/api/pads/${encodeURIComponent(padId)}`) {
        intercepted = true
        const localBody = JSON.parse(String(init.body))
        const localResponse = await originalFetch(input, init)
        const remoteResponse = await originalFetch(pathname, {
          method: 'PUT',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            ...localBody,
            html: `<p>${baseText} ${remoteText}</p>`,
            mapper: `e2e-remote-${padId}`,
            name: 'Remote collaborator',
          }),
        })
        await new Promise((resolve) => setTimeout(resolve, 100))
        window.fetch = originalFetch
        if (!localResponse.ok || !remoteResponse.ok) {
          observer.disconnect()
          clearTimeout(timeout)
          reject(new Error(`Concurrent edits failed with HTTP ${localResponse.status} and ${remoteResponse.status}`))
        }
        return localResponse
      }
      return originalFetch(input, init)
    }

    area.textContent = `${baseText} ${localText}`
    area.dispatchEvent(new InputEvent('input', {bubbles: true, inputType: 'insertText', data: localText}))
  }), {padId, baseText: (await editor.evaluate((area) => area.textContent))?.trim() || ''})

  assert.match(concurrentEdits, /Local concurrent edit/)
  assert.match(concurrentEdits, /Remote concurrent edit/)

  const updatesUrl = `/dopame/api/pads/${encodeURIComponent(padId)}/updates*`
  await window.route(updatesUrl, {status: 204}, {method: 'GET', times: 1})
  await window.route(updatesUrl, {abort: true}, {method: 'GET', times: 1})
  await editor.evaluate(async (_editor, id) => {
    const response = await fetch(`/dopame/api/pads/${encodeURIComponent(id)}/chat`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({text: 'Reconnect after the other window closes', mapper: `e2e-reconnect-${id}`, name: 'E2E reconnect'}),
    })
    if (!response.ok) throw new Error(`Reconnect trigger failed with HTTP ${response.status}`)
  }, padId)
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'error')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')

  await window.getByRole('button', {name: '设置'}).click()
  await expect(window.getByRole('heading', {name: '用户设置'})).toBeVisible()
  await expect(window.getByRole('heading', {name: 'Pad 设置'})).toBeVisible()
  await expect(window.locator('#settings-panel')).toHaveCSS('transform', 'none')
  await window.locator('#setting-line-numbers').uncheck()
  await expect(window.locator('#line-numbers')).toBeHidden()
  await window.locator('#setting-line-numbers').check()
  await expect(window.locator('#line-numbers')).toBeVisible()
  await window.locator('#pad-setting-author-colors').check()
  await window.getByRole('button', {name: '关闭设置'}).click()
  await window.getByRole('button', {name: '分享'}).click()
  await expect(window.getByRole('heading', {name: '分享此 Pad'})).toBeVisible()
  await window.locator('#share-link').focus()
  await window.keyboard.press('Escape')
  await expect(window.locator('#share-panel')).toBeHidden()
  await expect(window.getByRole('button', {name: '分享'})).toBeFocused()
  await window.getByRole('button', {name: '分享'}).click()
  await expect(window.locator('#share-link')).toHaveValue(/#pad=/)
  await expect(window.locator('#share-panel')).toHaveCSS('transform', 'none')
  await window.locator('#share-readonly').check()
  await expect(window.locator('#share-link')).toHaveValue(/\/read-only\//)
  await expect(window.locator('#share-embed')).toHaveValue(/read-only/)
  await window.getByRole('button', {name: '关闭分享'}).click()
  await window.getByRole('button', {name: '设置'}).click()
  await expect(window.locator('#settings-panel')).toHaveCSS('transform', 'none')
  await window.locator('#setting-sticky-chat').check()
  await expect(window.locator('#chat-panel')).toBeVisible()
  await expect(window.locator('#chat-toggle')).toBeVisible()
  await window.getByRole('button', {name: '关闭设置'}).click()
  await window.getByRole('button', {name: '返回首页'}).click()
  await window.getByRole('button', {name: padId}).click()
  await expect(window.getByRole('heading', {name: padId})).toBeVisible()
  await expect(window.locator('#chat-panel')).toBeVisible()
  await expect(window.locator('#chat-toggle')).toHaveAttribute('aria-expanded', 'true')
  await window.getByRole('button', {name: '设置'}).click()
  await expect(window.locator('#settings-panel')).toHaveCSS('transform', 'none')
  await window.locator('#setting-chat-users').check()
  await expect(window.locator('#editor-panel')).toHaveClass(/chat-and-users/)
  await expect(window.locator('#users-panel')).toBeVisible()
  await expect(window.locator('#chat-panel')).toBeVisible()
  await expect(window.locator('#chat-toggle')).toBeHidden()

  await window.locator('#setting-chat-users').uncheck()
  await window.getByRole('button', {name: '关闭设置'}).click()
  await window.getByRole('button', {name: '返回首页'}).click()
  const formattingPad = `${padId}-formatting`
  await window.getByLabel('Pad 名称').fill(formattingPad)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)
  await editor.click()
  await window.keyboard.type('Alpha')
  await window.keyboard.press('Enter')
  await expect(window.locator('#line-numbers li')).toHaveCount(2)
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await window.keyboard.type('Beta')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await window.keyboard.press('Control+a')
  await window.keyboard.press('Control+b')
  await expect(editor.locator('strong').first()).toHaveText('Alpha')
  await expect(editor.locator('strong').last()).toHaveText('Beta')
  await window.getByRole('button', {name: '加粗'}).click()
  await expect(editor.locator('strong')).toHaveCount(0)

  await window.keyboard.press('Control+a')
  await window.getByRole('button', {name: '无序列表'}).click()
  await expect(editor.locator('ul > li')).toHaveCount(2)
  await expect(editor.locator('ul > li').first()).toHaveText('Alpha')
  await expect(editor.locator('ul > li').last()).toHaveText('Beta')
  await expect(window.locator('#line-numbers li')).toHaveCount(2)
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await window.getByRole('button', {name: '返回首页'}).click()
  await window.getByRole('button', {name: formattingPad}).click()
  await expect(editor.locator('ul > li')).toHaveCount(2)
  await expect(window.locator('#line-numbers li').first()).toHaveCSS('line-height', '27px')
  await expect(editor).toHaveCSS('line-height', '27px')

  await editor.click()
  await editor.locator('ul > li').last().evaluate((item) => {
    const range = document.createRange()
    range.selectNodeContents(item)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(range)
  })
  await window.getByRole('button', {name: '缩进', exact: true}).click()
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await expect(editor.locator('ul ul li')).toHaveText('Beta')
  await window.getByRole('button', {name: '减少缩进'}).click()
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await expect(editor.locator('ul ul')).toHaveCount(0)
  await expect(editor.locator('ul > li')).toHaveCount(2)

  await window.keyboard.press('Control+a')
  await window.getByRole('button', {name: '无序列表'}).click()
  await expect(editor.locator('ul')).toHaveCount(0)
  await window.keyboard.press('Control+a')
  await window.getByRole('button', {name: '缩进', exact: true}).click()
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await expect(editor.locator('ul.indent li')).toHaveCount(2)
  await expect(editor.locator('ul.indent li').first()).toHaveText('Alpha')
  await expect(editor.locator('ul.indent li').last()).toHaveText('Beta')
  await window.keyboard.press('Control+a')
  await window.getByRole('button', {name: '减少缩进'}).click()
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await expect(editor.locator('ul')).toHaveCount(0)
  await expect(window.locator('#line-numbers li')).toHaveCount(2)

  await window.keyboard.press('Control+a')
  await window.getByRole('button', {name: '无序列表'}).click()
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  const beforeClear = await window.locator('#revision-slider').evaluate((slider) => Number((slider as HTMLInputElement).max))
  await editor.locator('ul li').last().evaluate((item) => {
    const text = document.createTreeWalker(item, NodeFilter.SHOW_TEXT).nextNode()!
    const selection = getSelection()!
    const range = document.createRange()
    range.setStart(text, 1)
    range.setEnd(text, 3)
    selection.removeAllRanges()
    selection.addRange(range)
  })
  await window.getByRole('button', {name: '清除作者颜色'}).click()
  const betaMarks = editor.locator('ul li').last().locator('.author-mark')
  await expect(betaMarks.first()).toHaveText('B')
  await expect(betaMarks.last()).toHaveText('a')
  assert.equal(await editor.locator('ul li').last().evaluate((item) => item.textContent), 'Beta')
  await expect(window.locator('#revision-slider')).toHaveAttribute('max', String(beforeClear + 1))
  await window.getByRole('button', {name: '撤销'}).click()
  await expect(betaMarks.first()).toHaveText('Beta')
  await window.getByRole('button', {name: '重做'}).click()
  await expect(betaMarks.first()).toHaveText('B')
  await window.getByRole('button', {name: '返回首页'}).click()
  await window.getByRole('button', {name: formattingPad}).click()
  await expect(betaMarks.first()).toHaveText('B')
  await expect(editor.locator('ul li').first().locator('.author-mark')).toHaveText('Alpha')
  const historicalColors = await editor.evaluate(async (_element, {padId, revision}) => {
    const response = await fetch(`/dopame/api/pads/${padId}/revisions/${revision}?authors=1`)
    return (await response.json()).html
  }, {padId: formattingPad, revision: beforeClear})
  assert.match(historicalColors, /<span class="author[^"]+">Beta<\/span>/)
  await window.getByRole('button', {name: '清除作者颜色'}).click()
  const clearDialog = window.getByRole('dialog', {name: '清除整篇的作者颜色'})
  await expect(clearDialog).toBeVisible()
  await clearDialog.getByRole('button', {name: '取消'}).click()
  await expect(betaMarks.first()).toHaveText('B')
  await window.getByRole('button', {name: '清除作者颜色'}).click()
  await clearDialog.getByRole('button', {name: '清除颜色'}).click()
  await expect(editor.locator('.author-mark')).toHaveCount(0)
  await expect(editor.locator('ul li')).toHaveCount(2)

  await editor.locator('ul li').last().evaluate((item) => {
    item.closest<HTMLElement>('#editor')!.focus()
    const range = document.createRange()
    range.selectNodeContents(item)
    range.collapse(false)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(range)
  })
  await window.keyboard.press('Enter')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await expect(editor.locator('ul li')).toHaveCount(3)
  assert.equal(await editor.evaluate(() => {
    const anchor = getSelection()?.anchorNode
    return (anchor instanceof Element ? anchor : anchor?.parentElement)?.closest('li')?.textContent
  }), '')
  await window.keyboard.press('Enter')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await expect(editor.locator('ul li')).toHaveCount(2)
  await window.keyboard.type('After the list')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  assert.ok(await editor.evaluate((area) => [...area.childNodes].some((node) => node.nodeName !== 'UL' && node.textContent?.includes('After the list'))))

  const remoteExcerpt = 'Remote presence excerpt!'
  const remainingParticipant = await editor.evaluate(async (_editor, {id, excerpt}) => {
    const mapper = `test-presence-${id}`
    const path = `/dopame/api/pads/${id}`
    const call = async (suffix: string, method = 'GET', body?: Record<string, unknown>) => {
      const response = await fetch(path + suffix, {
        method, headers: {'Content-Type': 'application/json'}, body: body && JSON.stringify({mapper, name: 'Presence tester', ...body}),
      })
      if (!response.ok) throw new Error(`Presence check failed with HTTP ${response.status}`)
      return response.status === 204 ? null : response.json()
    }
    for (const sessionId of ['first-window', 'second-window']) await call('/presence', 'POST', {sessionId})
    await call('/presence', 'DELETE', {sessionId: 'first-window'})
    const {contributors} = await call(`/authors?mapper=${encodeURIComponent(mapper)}`)
    await call('/presence', 'DELETE', {sessionId: 'second-window'})
    const {revisionCount} = await call('')
    await call('', 'PUT', {baseRevision: revisionCount - 1, html: `<p>${excerpt}</p>`})
    return contributors.filter((participant: {mapper: string}) => participant.mapper === mapper).length
  }, {id: formattingPad, excerpt: remoteExcerpt})
  assert.equal(remainingParticipant, 1, 'closing one window keeps the same author online in the other')
  const remoteMark = editor.locator('.author-mark').filter({hasText: remoteExcerpt}).first()
  await expect(remoteMark).toBeVisible()
  const fadedColor = await remoteMark.evaluate((mark) => getComputedStyle(mark).backgroundColor)
  await window.getByRole('button', {name: '设置'}).click()
  await expect(window.locator('#settings-panel')).toHaveCSS('transform', 'none')
  await window.locator('#setting-fade-authors').uncheck()
  await expect.poll(() => remoteMark.evaluate((mark) => getComputedStyle(mark).backgroundColor)).not.toBe(fadedColor)

  await window.locator('#setting-language').selectOption('en')
  await expect(window.getByRole('heading', {name: 'User settings'})).toBeVisible()
  await expect(window.getByRole('button', {name: 'Bold'})).toBeVisible()
  await expect(window.locator('html')).toHaveAttribute('lang', 'en')
  await window.getByRole('button', {name: 'Close settings'}).click()
  await window.getByRole('button', {name: 'Home'}).click()
  await expect(window.getByRole('heading', {name: 'Collaborative text editor'})).toBeVisible()
  await window.getByRole('button', {name: formattingPad}).click()
  await expect(window.getByRole('textbox', {name: 'Pad content'})).toContainText(remoteExcerpt)
  await window.getByRole('button', {name: 'Settings'}).click()
  await expect.poll(() => window.locator('#setting-language').evaluate((select) => (select as HTMLSelectElement).value)).toBe('en')
  await window.locator('#setting-language').selectOption('zh-CN')
  await expect(window.getByRole('heading', {name: '用户设置'})).toBeVisible()
  await expect(window.getByRole('button', {name: '加粗'})).toBeVisible()

  await window.getByRole('button', {name: '分享'}).click()
  await expect(window.locator('#share-panel')).toHaveCSS('transform', 'none')
  await window.locator('#share-readonly').uncheck()
  await expect(window.locator('#share-link')).toHaveValue(/#pad=/)
  const editableLink = await window.locator('#share-link').evaluate((input) => (input as HTMLInputElement).value)
  await window.locator('#share-readonly').check()
  await expect(window.locator('#share-link')).toHaveValue(/\/read-only\//)
  const readOnlyLink = await window.locator('#share-link').evaluate((input) => (input as HTMLInputElement).value)
  await window.getByRole('button', {name: '关闭分享'}).click()
  await window.getByRole('button', {name: '返回首页'}).click()
  await window.getByLabel('Pad 名称').fill(readOnlyLink)
  await window.getByRole('button', {name: '打开分享链接'}).click()
  await expect(editor).toContainText(remoteExcerpt)
  await expect(editor).toHaveAttribute('contenteditable', 'false')
  await expect(window.getByRole('button', {name: '加粗'})).toBeDisabled()
  await window.getByRole('button', {name: '导入/导出'}).click()
  await expect(window.locator('#import-actions')).toBeHidden()
  await expect(window.locator('#import-file')).toHaveAttribute('disabled', '')
  await expect(window.getByRole('button', {name: '导出 HTML'})).toBeVisible()
  await window.getByRole('button', {name: '打开历史版本'}).click()
  await expect(window.locator('#revision-preview')).toContainText(remoteExcerpt)
  await expect(window.getByRole('button', {name: '另存为新 Pad'})).toBeDisabled()
  assert.ok(await editor.evaluate(() => location.pathname.startsWith('/read-only/') && new URLSearchParams(location.hash.slice(1)).get('view') === 'timeslider'))
  await window.getByRole('button', {name: '返回实时 Pad'}).click()
  await expect(editor).toHaveAttribute('contenteditable', 'false')
  assert.ok(await editor.evaluate(() => location.pathname.startsWith('/read-only/')))
  await window.getByRole('button', {name: '返回首页'}).click()
  await window.getByLabel('Pad 名称').fill(editableLink)
  await window.getByRole('button', {name: '打开分享链接'}).click()
  await expect(editor).toHaveAttribute('contenteditable', 'true')
  await expect(window.getByRole('button', {name: '加粗'})).toBeEnabled()

  await editor.evaluate(async (_element, id) => {
    const path = `/dopame/api/pads/${id}`
    const author = {mapper: 'archive-test-author', name: 'Archive author'}
    const response = await fetch(`${path}/chat`, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({...author, text: 'Archive conversation'}),
    })
    if (!response.ok) throw new Error(`Chat save failed: ${response.status}`)
    const pad = await fetch(path).then((result) => result.json())
    const bookmark = await fetch(`${path}/saved-revisions`, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({...author, revision: pad.revisionCount - 1}),
    })
    if (!bookmark.ok) throw new Error(`Bookmark save failed: ${bookmark.status}`)
  }, formattingPad)
  const archivePath = join(home, `${formattingPad}.etherpad`)
  await window.getByRole('button', {name: '导入/导出'}).click()
  await expect(window.locator('#export-panel')).toHaveCSS('transform', 'none')
  await window.getByRole('button', {name: '导出 Etherpad 归档'}).click()
  await expect(window.getByRole('button', {name: '下载文件'})).toBeVisible()
  await expect(window.locator('#export-panel')).toHaveCSS('transform', 'none')
  await acde.chooseSaveFile(archivePath)
  await window.getByRole('button', {name: '下载文件'}).click()
  await expect.poll(async () => readFile(archivePath, 'utf8').catch(() => '')).toContain('Archive conversation')
  const archive = JSON.parse(await readFile(archivePath, 'utf8'))
  assert.ok(archive[`pad:${formattingPad}`].head > 1)
  assert.match(archive[`pad:${formattingPad}`].atext.text, /Remote presence excerpt/)
  assert.equal(archive[`pad:${formattingPad}`].savedRevisions.length, 1)
  const chatAuthorId = archive[`pad:${formattingPad}:chat:0`].userId
  assert.equal(archive[`globalAuthor:${chatAuthorId}`].name, 'Archive author')
  await window.getByRole('button', {name: '关闭导入导出'}).click()

  await window.getByRole('button', {name: '打开历史版本'}).click()
  await window.locator('#revision-slider').focus()
  await window.keyboard.press('Home')
  await expect(window.locator('#revision-label')).toHaveText(/修订 1 \/ 共 /)
  await window.getByRole('button', {name: '导出此修订 Etherpad 归档'}).click()
  const historyArchive = JSON.parse(await window.locator('#export-preview').evaluate((element) => element.textContent!))
  assert.equal(historyArchive[`pad:${formattingPad}`].head, 0)
  assert.equal(historyArchive[`pad:${formattingPad}`].chatHead, -1)
  assert.deepEqual(historyArchive[`pad:${formattingPad}`].savedRevisions, [])
  assert.equal(historyArchive[`pad:${formattingPad}:revs:1`], undefined)
  await window.getByRole('button', {name: '返回实时 Pad'}).click()
  await window.getByRole('button', {name: '导入/导出'}).click()
  await expect(window.locator('#export-panel')).toHaveCSS('transform', 'none')
  await acde.chooseFiles([archivePath])
  await window.locator('#import-file').click()
  await window.getByRole('button', {name: '导入文件', exact: true}).click()
  await window.getByLabel('新 Pad 名称').fill(formattingPad)
  await window.getByRole('button', {name: '导入为新 Pad'}).click()
  await expect(window.locator('#archive-import-error')).toContainText('A Pad with this name already exists')
  const copiedPad = `${formattingPad}-copy`
  await window.getByLabel('新 Pad 名称').fill(copiedPad)
  await window.getByRole('button', {name: '导入为新 Pad'}).click()
  await acknowledgePadToken(window)
  await expect(window.getByRole('heading', {name: copiedPad})).toBeVisible()
  await expect(editor).toContainText(remoteExcerpt)
  await expect(window.locator('#revision-slider')).toHaveAttribute('max', String(archive[`pad:${formattingPad}`].head))
  await expect(window.locator('#chat-messages')).toContainText('Archive conversation')
  await window.getByRole('button', {name: '打开历史版本'}).click()
  await expect(window.locator('#timeslider-markers button')).toHaveCount(1)
  await window.getByRole('button', {name: '返回实时 Pad'}).click()
  await window.getByRole('button', {name: '导入/导出'}).click()
  await expect(window.locator('#export-panel')).toHaveCSS('transform', 'none')
  await acde.chooseFiles([officeDocx])
  await window.getByRole('button', {name: '选择导入文件'}).click()
  await window.getByRole('button', {name: '导入文件', exact: true}).click()
  await expect(editor.locator('ul > li strong')).toContainText('First revision retry')
  await expect(window.locator('#export-status')).toContainText(`${padId}.docx`)
})

test('imports and exports Markdown for the live Pad and a historical revision', {timeout: 180000}, async ({app}) => {
  const window = app!
  const padId = `markdown-${Date.now().toString(36)}`
  const filename = `${padId}.md`
  const exportName = `${padId}-export.md`
  const markdown = [
    '## 迁移说明',
    '',
    '包含 **加粗**、*斜体*、~~删除线~~ 和 <u>下划线</u>。',
    '',
    '- 第一项',
    '  - 嵌套项',
    '',
    '1. 有序项',
    '',
    '<script>alert(1)</script>',
  ].join('\n')
  await waitUntilPadCanBeCreated(window)
  await window.locator('body').evaluate((_body, {filename, markdown, exportName}) => {
    // The VM's native file portal cannot accept scripted picker responses.
    Object.assign(window, {
      showOpenFilePicker: async () => [{getFile: async () => new File([markdown], filename, {type: 'text/markdown'})}],
      showSaveFilePicker: async ({suggestedName}: {suggestedName: string}) => {
        if (suggestedName !== filename) throw new Error(`Unexpected default filename: ${suggestedName}`)
        return {
          name: exportName,
          createWritable: async () => ({
            write: async (content: string) => {
              const {fs} = await import('acde:fs')
              await fs.writeFile('downloads', exportName, content, {create: 'new'})
            },
            close: async () => {},
          }),
        }
      },
    })
  }, {filename, markdown, exportName})
  await window.locator('#pad-name').fill(padId)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)
  const editor = window.getByRole('textbox', {name: '文档正文'})
  await editor.fill('原始版本')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')

  await window.getByRole('button', {name: '导入/导出'}).click()
  await window.getByRole('button', {name: '选择导入文件'}).click()
  await window.getByRole('button', {name: '导入文件', exact: true}).click()
  await expect(editor.locator('strong').first()).toHaveText('迁移说明')
  await expect(editor.locator('strong').last()).toHaveText('加粗')
  await expect(editor.locator('em')).toHaveText('斜体')
  await expect(editor.locator('u')).toHaveText('下划线')
  await expect(editor.locator('ul ul li')).toHaveText('嵌套项')
  await expect(editor.locator('ol > li')).toHaveText('有序项')
  await expect(editor.locator('li')).toHaveCount(3)
  await expect(editor.locator('script')).toHaveCount(0)
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')

  await window.getByRole('button', {name: '导出 Markdown'}).click()
  const livePreview = window.locator('#export-preview')
  await expect(livePreview).toContainText('**加粗**')
  await expect(livePreview).toContainText('- 第一项')
  const expectedMarkdown = await livePreview.evaluate((preview) => preview.textContent)
  await window.getByRole('button', {name: '下载文件'}).click()
  await expect.poll(() => livePreview.evaluate(async (_preview, name) => {
    const {fs} = await import('acde:fs')
    return (await fs.readText('downloads', name).catch(() => null))?.text
  }, exportName)).toBe(expectedMarkdown)
  await window.getByRole('button', {name: '关闭导入导出'}).click()

  await window.getByRole('button', {name: '打开历史版本'}).click()
  await window.locator('#revision-slider').evaluate((element) => {
    const slider = element as HTMLInputElement
    slider.value = '1'
    slider.dispatchEvent(new Event('input', {bubbles: true}))
  })
  await expect(window.locator('#revision-preview')).toHaveText('原始版本')
  await window.getByRole('button', {name: '导出此修订 Markdown'}).click()
  await expect(window.locator('#export-preview')).toHaveText('原始版本')
  await expect(window.locator('#export-preview')).not.toContainText('迁移说明')
})

test('copies the selected historical revision into a new Pad without changing the source', {timeout: 180000}, async ({app}) => {
  const window = app!
  const padId = `revision-copy-${Date.now().toString(36)}`
  const destination = `${padId}-snapshot`
  const occupied = `${padId}-occupied`
  await waitUntilPadCanBeCreated(window)
  await window.locator('#pad-name').fill(padId)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)
  const editor = window.getByRole('textbox', {name: '文档正文'})
  await editor.fill('可恢复的旧稿')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await editor.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const selected = getSelection()!
    selected.removeAllRanges()
    selected.addRange(range)
  })
  await window.getByRole('button', {name: '加粗'}).click()
  await expect(editor.locator('strong')).toHaveText('可恢复的旧稿')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await window.getByRole('button', {name: '打开历史版本'}).click()
  await expect(window.locator('#revision-preview strong')).toHaveText('可恢复的旧稿')
  const oldRevision = await window.locator('#revision-slider').evaluate((element) => (element as HTMLInputElement).value)
  await window.getByRole('button', {name: '返回实时 Pad'}).click()
  await editor.fill('后续新稿')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')

  await window.locator('body').evaluate(async (_body, {id}) => {
    const response = await fetch('/dopame/api/pads', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({padId: id, mapper: `revision-copy-${id}`, name: 'Revision copy test'}),
    })
    if (!response.ok) throw new Error(`Could not create the conflict Pad: ${response.status}`)
  }, {id: occupied})
  const sourceBefore = await window.locator('body').evaluate(async (_body, id) => {
    const response = await fetch(`/dopame/api/pads/${id}`)
    return response.json()
  }, padId)
  await window.getByRole('button', {name: '打开历史版本'}).click()
  await window.locator('#revision-slider').evaluate((element, value) => {
    const slider = element as HTMLInputElement
    slider.value = value
    slider.dispatchEvent(new Event('input', {bubbles: true}))
  }, oldRevision)
  await expect(window.locator('#revision-preview strong')).toHaveText('可恢复的旧稿')
  await window.getByRole('button', {name: '另存为新 Pad'}).click()
  const nameField = window.getByLabel('新 Pad 名称')
  await nameField.fill(occupied)
  await window.getByRole('button', {name: '创建副本'}).click()
  await expect(window.locator('#revision-copy-error')).toContainText('该名称已被使用')
  await nameField.fill(destination)
  await window.getByRole('button', {name: '创建副本'}).click()
  await acknowledgePadToken(window)
  await expect(window.getByRole('heading', {name: destination})).toBeVisible()
  await expect(editor.locator('strong')).toHaveText('可恢复的旧稿')
  await expect(editor).not.toContainText('后续新稿')
  await expect(window.locator('#revision-slider')).toHaveAttribute('max', '1')
  const sourceAfter = await window.locator('body').evaluate(async (_body, id) => {
    const response = await fetch(`/dopame/api/pads/${id}`)
    return response.json()
  }, padId)
  assert.deepEqual(sourceAfter, sourceBefore)
})

test('shows the insertion point and edits at the clicked position', async ({app}) => {
  const window = app!
  const editor = window.getByRole('textbox', {name: '文档正文'})
  const caret = window.locator('#editor-caret')
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  await window.locator('#pad-name').fill('editor-caret-qa')
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)
  await expect(window.locator('style.etherpad-app-styles-runtime')).toHaveCount(1)
  const heading = await editor.evaluate((area) => {
    const paper = area.getBoundingClientRect()
    const title = document.querySelector('#pad-title')!.getBoundingClientRect()
    const status = document.querySelector('#sync-status')!.getBoundingClientRect()
    return {leftDifference: Math.abs(title.left - paper.left),
      abovePaper: title.bottom <= paper.top && status.bottom <= paper.top,
      sameRow: title.top <= status.top && status.bottom <= title.bottom}
  })
  assert.ok(heading.leftDifference < 2 && heading.abovePaper && heading.sameRow, JSON.stringify(heading))
  await editor.click()
  await expect(editor).toBeFocused()
  await window.keyboard.type('ABCD')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')

  const point = await editor.evaluate((area) => {
    const text = document.createTreeWalker(area, NodeFilter.SHOW_TEXT).nextNode()!
    const range = document.createRange()
    range.setStart(text, 2)
    range.collapse(true)
    const rect = range.getBoundingClientRect()
    return {x: rect.left, y: rect.top + rect.height / 2}
  })
  await window.mouse.click(point.x, point.y)
  await window.keyboard.type('X')
  await expect(editor).toHaveText('ABXCD')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await expect(caret).toBeVisible()
  const caretAlignment = () => editor.evaluate((area) => {
    const selection = getSelection()!
    const range = document.createRange()
    range.setStart(selection.focusNode!, selection.focusOffset)
    range.collapse(true)
    return {
      drawn: document.querySelector('#editor-caret')!.getBoundingClientRect().left,
      selection: range.getBoundingClientRect().left,
    }
  })
  await expect.poll(async () => {
    const {drawn, selection} = await caretAlignment()
    return Math.abs(drawn - selection)
  }).toBeLessThan(3)
  const before = (await caretAlignment()).drawn
  const caretOpacity = () => caret.evaluate((element) => getComputedStyle(element).opacity)
  await expect.poll(caretOpacity).toBe('0')
  await window.keyboard.press('ArrowLeft')
  await expect.poll(async () => {
    const {drawn, selection} = await caretAlignment()
    return Math.abs(drawn - selection) < 3 && drawn < before
  }).toBe(true)
  await expect.poll(caretOpacity).toBe('1')
  await window.keyboard.press('Shift+ArrowLeft')
  await expect(caret).toBeHidden()
  await window.keyboard.press('End')
  await expect(caret).toBeVisible()
  const lineTop = await caret.evaluate((element) => element.getBoundingClientRect().top)
  await window.keyboard.press('Enter')
  const caretState = () => editor.evaluate((area) => {
    const selection = getSelection()!
    const range = selection.getRangeAt(0)
    const preceding = range.cloneRange()
    preceding.selectNodeContents(area)
    preceding.setEnd(range.startContainer, range.startOffset)
    return {
      html: area.innerHTML,
      before: preceding.cloneContents().querySelectorAll('br').length,
      prefix: preceding.toString(),
      container: selection.anchorNode?.nodeName,
      offset: selection.anchorOffset,
      rangeTop: range.getBoundingClientRect().top,
      neighbors: [selection.anchorOffset - 1, selection.anchorOffset].map((index) => {
        const node = selection.anchorNode!.childNodes[index]
        if (!node) return null
        const adjacent = document.createRange()
        if (node.nodeType === Node.TEXT_NODE) adjacent.setStart(node, index < selection.anchorOffset ? node.length : 0)
        else if (node.nodeName === 'BR') adjacent.setStartBefore(node)
        else return node.getBoundingClientRect().top
        adjacent.collapse(true)
        const rect = adjacent.getBoundingClientRect()
        return [rect.top, rect.height]
      }),
      top: document.querySelector('#editor-caret')!.getBoundingClientRect().top,
    }
  })
  const beforeSave = await caretState()
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  const afterSave = await caretState()
  assert.ok(afterSave.top > lineTop, JSON.stringify({lineTop, beforeSave, afterSave}))
  await window.keyboard.type('Next line')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  const savedText = await editor.evaluate(async () => {
    const response = await fetch('/dopame/api/pads/editor-caret-qa/export/text')
    if (!response.ok) throw new Error(`Text export failed with HTTP ${response.status}`)
    return response.text()
  })
  assert.equal(savedText.trimEnd(), 'ABXCD\nNext line')
  await window.getByRole('button', {name: '设置', exact: true}).click()
  await expect(caret).toBeHidden()
})

test('drags to select a passage and moves vertically at the same column', async ({app}) => {
  const window = app!
  const editor = window.locator('#editor')
  const caret = window.locator('#editor-caret')
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  await window.locator('#pad-name').fill('editor-selection-qa')
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)
  await editor.click()
  await window.keyboard.type('ABCDEFGHIJ')
  await window.keyboard.press('Enter')
  await window.keyboard.type('XY')
  await window.keyboard.press('Enter')
  await window.keyboard.type('0123456789')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')

  const points = await editor.evaluate((area) => {
    const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT)
    const nodes: Text[] = []
    let node
    while ((node = walker.nextNode())) nodes.push(node as Text)
    const point = (value: string, offset: number) => {
      const text = nodes.find((node) => node.data === value)!
      const range = document.createRange()
      range.setStart(text, offset)
      range.collapse(true)
      const rect = range.getBoundingClientRect()
      return {x: rect.left, y: rect.top + rect.height / 2}
    }
    return {start: point('ABCDEFGHIJ', 2), end: point('ABCDEFGHIJ', 6), last: point('0123456789', 8)}
  })
  const selectionText = () => editor.evaluate(() => getSelection()!.toString())
  await window.mouse.move(points.start.x, points.start.y)
  await window.mouse.down()
  await window.mouse.move(points.end.x, points.end.y, {steps: 5})
  await window.mouse.up()
  await expect.poll(selectionText).toBe('CDEF')
  await expect(caret).toBeHidden()
  await window.getByRole('button', {name: '加粗'}).click()
  await expect(editor.locator('strong')).toHaveText('CDEF')

  await window.mouse.click(points.last.x, points.last.y)
  const readPosition = () => editor.evaluate(() => {
    const selection = getSelection()!
    return {text: selection.focusNode?.textContent, offset: selection.focusOffset}
  })
  await expect.poll(readPosition).toEqual({text: '0123456789', offset: 8})
  await window.keyboard.press('ArrowUp')
  await expect.poll(readPosition).toEqual({text: 'XY', offset: 2})
  await window.keyboard.press('ArrowDown')
  await expect.poll(readPosition).toEqual({text: '0123456789', offset: 8})
})

test('keeps the insertion point on the intended blank line', async ({app}) => {
  const window = app!
  const editor = window.locator('#editor')
  const caret = window.locator('#editor-caret')
  const padId = 'blank-line-caret-qa'
  const sync = window.locator('#sync-status')
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  await window.locator('#pad-name').fill(padId)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)
  await editor.evaluate(async (_area, padId) => {
    const path = `/dopame/api/pads/${padId}`
    const {revisionCount} = await fetch(path).then((response) => response.json())
    const response = await fetch(path, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({html: 'ALPHA<br><br><br>OMEGA', baseRevision: revisionCount - 1,
        mapper: 'blank-line-test-author', name: 'Blank line test author'}),
    })
    if (!response.ok) throw new Error(await response.text())
  }, padId)
  await expect.poll(() => editor.evaluate((area) => area.textContent)).toBe('ALPHAOMEGA')
  await expect(window.locator('#line-numbers li')).toHaveCount(4)
  const first = await editor.evaluate((area) => {
    const text = document.createTreeWalker(area, NodeFilter.SHOW_TEXT).nextNode() as Text
    const point = (offset: number) => {
      const range = document.createRange()
      range.setStart(text, offset)
      range.collapse(true)
      const rect = range.getBoundingClientRect()
      return {x: rect.left, y: rect.top + rect.height / 2}
    }
    return {start: point(0), end: point(text.length), height: parseFloat(getComputedStyle(area).lineHeight)}
  })
  const beforeCaret = () => editor.evaluate((area) => {
    const range = getSelection()!.getRangeAt(0).cloneRange()
    const before = document.createRange()
    before.selectNodeContents(area)
    before.setEnd(range.startContainer, range.startOffset)
    return {text: before.toString(), breaks: before.cloneContents().querySelectorAll('br').length}
  })
  const caretTop = () => caret.evaluate((element) => element.getBoundingClientRect().top)
  const expectBlankLine = async (line: number, firstTop: number) => {
    await expect.poll(beforeCaret).toEqual({text: 'ALPHA', breaks: line - 1})
    await expect(caret).toBeVisible()
    await expect.poll(async () => Math.abs((await caretTop()) - firstTop - (line - 1) * first.height)).toBeLessThan(3)
    await expect.poll(async () => Math.abs(await caret.evaluate((element) => element.getBoundingClientRect().left) - first.start.x)).toBeLessThan(3)
  }
  await window.mouse.click(first.end.x, first.end.y)
  await expect(caret).toBeVisible()
  const firstTop = await caretTop()
  await editor.evaluate((area, {x, y}) => {
    // Some Dopame sessions count a rapid click on a different row as a double click.
    area.dispatchEvent(new MouseEvent('click', {bubbles: true, detail: 2, clientX: x, clientY: y}))
  }, {x: first.start.x + 12, y: first.start.y + first.height})
  await expectBlankLine(2, firstTop)
  await window.mouse.click(first.start.x + 12, first.start.y + 2 * first.height)
  await expectBlankLine(3, firstTop)
  await window.keyboard.press('Home')
  await expectBlankLine(3, firstTop)
  await window.keyboard.press('ArrowUp')
  await expectBlankLine(2, firstTop)
  await window.keyboard.press('ArrowDown')
  await expectBlankLine(3, firstTop)

  await window.mouse.click(first.end.x, first.end.y)
  await window.keyboard.press('Enter')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expectBlankLine(2, firstTop)
  await window.keyboard.type('INSERTED')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  const text = await editor.evaluate(async (_area, padId) => {
    const response = await fetch(`/dopame/api/pads/${padId}/export/text`)
    if (!response.ok) throw new Error(await response.text())
    return response.text()
  }, padId)
  assert.equal(text.trimEnd(), 'ALPHA\nINSERTED\n\n\nOMEGA')
})

test('moves to document boundaries with Control+Home and Control+End', async ({app}) => {
  const window = app!
  const editor = window.getByRole('textbox', {name: '文档正文'})
  const sync = window.locator('#sync-status')
  const padId = 'document-boundaries-qa'
  await waitUntilPadCanBeCreated(window)
  await window.locator('#pad-name').fill(padId)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)

  const lines = ['ALPHA', '', ...Array.from({length: 45}, (_, i) => `Line ${i + 1}`), 'OMEGA']
  await editor.evaluate(async (_area, {padId, lines}) => {
    const path = `/dopame/api/pads/${padId}`
    const {revisionCount} = await fetch(path).then((response) => response.json())
    const response = await fetch(path, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({html: lines.join('<br>'), baseRevision: revisionCount - 1,
        mapper: 'document-boundaries-test', name: 'Boundary test author'}),
    })
    if (!response.ok) throw new Error(await response.text())
  }, {padId, lines})
  const text = lines.join('')
  await expect.poll(() => editor.evaluate((area) => area.textContent)).toBe(text)
  await editor.evaluate((area) => {
    area.focus()
    const firstText = document.createTreeWalker(area, NodeFilter.SHOW_TEXT).nextNode()!
    getSelection()!.collapse(firstText, 2)
  })
  const selection = () => editor.evaluate((area) => {
    const {anchorNode, anchorOffset, focusNode, focusOffset} = getSelection()!
    const offsetOf = (node: Node | null, offset: number) => {
      if (!node || !area.contains(node)) return -1
      const before = document.createRange()
      before.selectNodeContents(area)
      before.setEnd(node, offset)
      return before.toString().length
    }
    return [offsetOf(anchorNode, anchorOffset), offsetOf(focusNode, focusOffset)]
  })
  const scrollTop = () => editor.evaluate((area) => window.scrollY + area.parentElement!.scrollTop)
  const focusIsVisible = () => editor.evaluate(() => {
    const {focusNode, focusOffset} = getSelection()!
    const caret = document.createRange()
    caret.setStart(focusNode!, focusOffset)
    caret.collapse(true)
    const {top, bottom} = caret.getBoundingClientRect()
    return top >= 0 && bottom <= window.innerHeight && bottom > top
  })
  await expect.poll(selection).toEqual([2, 2])
  await window.keyboard.press('Control+End')
  await expect.poll(selection).toEqual([text.length, text.length])
  await expect.poll(scrollTop).toBeGreaterThan(0)
  await expect.poll(focusIsVisible).toBe(true)
  await window.keyboard.press('Control+Shift+Home')
  await expect.poll(selection).toEqual([text.length, 0])
  await expect.poll(scrollTop).toBe(0)
  await window.keyboard.press('Control+Home')
  await expect.poll(selection).toEqual([0, 0])
  await window.keyboard.press('Control+Shift+End')
  await expect.poll(selection).toEqual([0, text.length])
  await window.keyboard.press('Control+End')
  await expect.poll(selection).toEqual([text.length, text.length])
  await window.keyboard.press('Enter')
  await expect.poll(() => window.locator('#editor-caret').evaluate((caret) => {
    const {top, bottom} = caret.getBoundingClientRect()
    return top >= 0 && bottom <= window.innerHeight && bottom > top
  })).toBe(true)
  await window.keyboard.type('APPENDED')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  const saved = () => editor.evaluate(async (_area, id) => {
    const response = await fetch(`/dopame/api/pads/${id}/export/text`)
    if (!response.ok) throw new Error(await response.text())
    return response.text()
  }, padId)
  await expect.poll(saved).toBe([...lines, 'APPENDED', ''].join('\n'))
  await expect.poll(focusIsVisible).toBe(true)
})

test('inserts physical Space keys as text and Enter as a line break', async ({app}) => {
  const window = app!
  const editor = window.locator('#editor')
  const sync = window.locator('#sync-status')
  const id = 'space-key-qa'
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  await window.locator('#pad-name').fill(id)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)
  await editor.click()
  await window.keyboard.type('alpha')
  const text = () => editor.evaluate((area) => area.textContent)
  await window.keyboard.press('Space')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect.poll(text).toBe('alpha ')
  await window.keyboard.press('Space')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect.poll(text).toBe('alpha  ')
  await window.keyboard.type('beta')
  await expect.poll(text).toBe('alpha  beta')
  await expect(window.locator('#line-numbers li')).toHaveCount(1)
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect.poll(text).toBe('alpha  beta')
  await window.keyboard.press('Enter')
  await window.keyboard.type('gamma')
  await window.keyboard.press('Space')
  await window.keyboard.type('delta')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  const savedText = () => editor.evaluate(async (_area, id) => {
    const response = await fetch(`/dopame/api/pads/${id}/export/text`)
    if (!response.ok) throw new Error(await response.text())
    return response.text()
  }, id)
  assert.equal((await savedText()).trimEnd(), 'alpha  beta\ngamma delta')

  await window.keyboard.press('Enter')
  await window.keyboard.type('    third line')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  assert.equal((await savedText()).trimEnd(), 'alpha  beta\ngamma delta\n    third line')
  const secondEnd = await editor.evaluate((area) => {
    const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
    let line = 0
    let last: Text | undefined
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeName === 'BR' && ++line === 2) break
      if (line === 1 && node.nodeType === Node.TEXT_NODE) last = node as Text
    }
    const range = document.createRange()
    range.setStart(last!, last!.length)
    range.collapse(true)
    const rect = range.getBoundingClientRect()
    return {x: rect.right - 3, y: rect.top + rect.height / 2, top: rect.top}
  })
  const insertionPoint = () => editor.evaluate((area) => {
    const range = getSelection()!.getRangeAt(0)
    const before = document.createRange()
    before.selectNodeContents(area)
    before.setEnd(range.startContainer, range.startOffset)
    return {breaks: before.cloneContents().querySelectorAll('br').length, text: before.toString()}
  })
  await editor.evaluate((area) => {
    const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT)
    let nextLine: Text | undefined
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.textContent === '    third line') nextLine = node as Text
    }
    if (!nextLine) throw new Error('Missing indented following line')
    const descriptor = Object.getOwnPropertyDescriptor(document, 'caretPositionFromPoint')
    Object.defineProperty(document, 'caretPositionFromPoint', {
      configurable: true,
      value: () => ({offsetNode: nextLine!, offset: 0}),
    })
    area.addEventListener('click', () => {
      if (descriptor) Object.defineProperty(document, 'caretPositionFromPoint', descriptor)
      else Reflect.deleteProperty(document, 'caretPositionFromPoint')
    }, {once: true})
  })
  await window.mouse.click(secondEnd.x, secondEnd.y)
  assert.deepEqual(await insertionPoint(), {breaks: 1, text: 'alpha  betagamma delta'})
  const caretTop = () => window.locator('#editor-caret').evaluate((caret) => caret.getBoundingClientRect().top)
  for (const spaces of [' ', '  ']) {
    await window.keyboard.press('Space')
    assert.deepEqual(await insertionPoint(), {breaks: 1, text: 'alpha  betagamma delta' + spaces})
    await expect(sync).toHaveAttribute('data-state', 'ready')
    assert.deepEqual(await insertionPoint(), {breaks: 1, text: 'alpha  betagamma delta' + spaces})
    await expect.poll(async () => Math.abs(await caretTop() - (secondEnd.top + 3))).toBeLessThan(3)
    assert.equal((await savedText()).trimEnd(), 'alpha  beta\ngamma delta' + spaces + '\n    third line')
  }
  await window.keyboard.type('123')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  assert.equal((await savedText()).trimEnd(), 'alpha  beta\ngamma delta  123\n    third line')
})

test('keeps chat history, unread counts and the reader’s scroll position', async ({app}) => {
  const window = app!
  const id = 'chat-history-qa'
  const toggle = window.locator('#chat-toggle')
  const messages = window.locator('#chat-messages')
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  await window.locator('body').evaluate(async (_body, padId) => {
    const identity = {mapper: 'archive-chat-qa-author', name: 'Historical author'}
    const post = async (url: string, data: object) => {
      const response = await fetch(url, {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({...identity, ...data}),
      })
      if (!response.ok) throw new Error(await response.text())
    }
    await post('/dopame/api/pads', {padId})
    for (let index = 1; index <= 105; index++) {
      await post(`/dopame/api/pads/${padId}/chat`, {text: `Historical message ${index}.`})
    }
  }, id)
  await window.getByLabel('Pad 名称').fill(id)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await expect(window.getByRole('heading', {name: id})).toBeVisible()
  await expect(messages.locator('li')).toHaveCount(100)
  await expect(messages.locator('li').first()).toContainText('Historical message 6.')
  await expect(window.locator('#chat-count')).toHaveText('0')

  const sendFromPeer = (text: string) => window.locator('body').evaluate(async (_body, {id, text}) => {
    const response = await fetch(`/dopame/api/pads/${id}/chat`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        mapper: localStorage.getItem('etherpad.author-mapper'), name: 'Dopame 用户',
        sessionId: 'another-chat-window', text,
      }),
    })
    if (!response.ok) throw new Error(await response.text())
  }, {id, text})
  await sendFromPeer('New message while closed')
  await expect(window.locator('#chat-count')).toHaveText('1')
  await toggle.click()
  await expect(window.locator('#chat-count')).toHaveText('0')
  await expect(messages.locator('time').last()).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/)
  const gap = () => messages.evaluate((list) => list.scrollHeight - list.clientHeight - list.scrollTop)
  await expect.poll(gap).toBeLessThan(24)

  await messages.evaluate((list) => { list.scrollTop = 0 })
  await sendFromPeer('New while reading older messages')
  await expect(messages.locator('li').last()).toContainText('New while reading older messages')
  assert.equal(await messages.evaluate((list) => list.scrollTop), 0)
  await messages.evaluate((list) => {
    const focus = list.focus.bind(list)
    list.focus = () => {
      focus()
      list.scrollTop = 0
    }
  })
  const historyAnchor = messages.locator('li').filter({hasText: 'Historical message 6.'})
  const offsetFromList = () => historyAnchor.evaluate((item) => {
    return item.getBoundingClientRect().top - item.parentElement!.getBoundingClientRect().top
  })
  const anchorBefore = await offsetFromList()
  await window.getByRole('button', {name: '加载更早消息'}).click()
  await expect(messages.locator('li').first()).toContainText('Historical message 1.')
  await expect(messages.locator('li')).toHaveCount(107)
  await expect.poll(async () => Math.abs(await offsetFromList() - anchorBefore)).toBeLessThan(3)
  await expect(window.locator('#chat-load-older')).toBeHidden()

  await window.locator('body').evaluate(() => {
    const originalFetch = globalThis.fetch.bind(globalThis)
    const waitForClose = new Promise<void>((resolve) => {
      document.querySelector('#close-chat')!.addEventListener('click', () => resolve(), {once: true})
    })
    globalThis.fetch = async (input, init) => {
      if (init?.method === 'POST' && input.toString().endsWith('/chat')) {
        globalThis.fetch = originalFetch
        await waitForClose
      }
      return originalFetch(input, init)
    }
  })
  await window.getByLabel('聊天消息').fill('Sent here')
  await window.getByRole('button', {name: '发送'}).click()
  await window.getByRole('button', {name: '收起聊天'}).click()
  await expect(window.locator('#chat-panel')).toBeHidden()
  await expect(messages.locator('li').last()).toContainText('Sent here')
  await expect(window.locator('#chat-count')).toHaveText('0')
})

test('opens Pad settings and shares the selected Timeslider revision', async ({app}) => {
  const window = app!
  const editor = window.locator('#editor')
  const preview = window.locator('#revision-preview')
  const slider = window.locator('#revision-slider')
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  await window.getByLabel('Pad 名称').fill('history-share-qa')
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)
  await editor.fill('First shared revision')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await editor.fill('Live content after the shared revision')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await window.getByRole('button', {name: '打开历史版本'}).click()
  await expect(preview).toContainText('Live content after the shared revision')
  await window.getByRole('button', {name: '上一个修订'}).click()
  await expect(preview).toHaveText('First shared revision')
  const revision = await slider.evaluate((input) => (input as HTMLInputElement).value)

  const settings = window.getByRole('button', {name: '设置', exact: true})
  await settings.click()
  await expect(window.getByRole('heading', {name: '用户设置'})).toBeVisible()
  await expect(window.getByRole('heading', {name: 'Pad 设置'})).toBeVisible()
  await window.getByRole('button', {name: '关闭设置'}).click()
  await expect(settings).toBeFocused()

  const share = window.getByRole('button', {name: '分享', exact: true})
  await share.click()
  await expect(window.locator('#share-panel')).toHaveCSS('transform', 'none')
  await window.locator('#share-readonly').uncheck()
  await expect(window.locator('#share-link')).toHaveValue(new RegExp(`view=timeslider&rev=${revision}$`))
  const editableLink = await window.locator('#share-link').evaluate((input) => (input as HTMLInputElement).value)
  await window.locator('#share-readonly').check()
  await expect(window.locator('#share-link')).toHaveValue(new RegExp(`/read-only/[^#]+#view=timeslider&rev=${revision}$`))
  const readonlyLink = await window.locator('#share-link').evaluate((input) => (input as HTMLInputElement).value)
  await expect(window.locator('#share-embed')).toHaveValue(new RegExp(`rev=${revision}"`))
  await window.getByRole('button', {name: '关闭分享'}).click()
  await expect(share).toBeFocused()

  for (const [link, mode] of [[readonlyLink, 'false'], [editableLink, 'true']]) {
    await window.getByRole('button', {name: '返回实时 Pad'}).click()
    await window.getByRole('button', {name: '返回首页'}).click()
    await window.getByLabel('Pad 名称').fill(link)
    await window.getByRole('button', {name: '打开分享链接'}).click()
    await expect(preview).toHaveText('First shared revision')
    await expect(editor).toHaveAttribute('contenteditable', mode)
  }
})

test('compares selected history revisions line by line', async ({app}) => {
  const window = app!
  const editor = window.locator('#editor')
  const slider = window.locator('#revision-slider')
  const padId = `revision-compare-${Date.now().toString(36)}`
  await waitUntilPadCanBeCreated(window)
  await window.getByLabel('Pad 名称').fill(padId)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)
  await editor.fill('议题一')
  await window.keyboard.press('Enter')
  await window.keyboard.type('旧预算')
  await window.keyboard.press('Enter')
  await window.keyboard.type('保留项')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  await editor.click()
  await window.keyboard.press('ControlOrMeta+a')
  await window.keyboard.type('议题一')
  await window.keyboard.press('Enter')
  await window.keyboard.type('新预算')
  await window.keyboard.press('Enter')
  await window.keyboard.type('保留项')
  await window.keyboard.press('Enter')
  await window.keyboard.type('新增议题')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')
  const revisions = await window.locator('body').evaluate(async (_body, id) => {
    const timeline = await fetch(`/dopame/api/pads/${id}/timeslider`).then((response) => response.json())
    return Promise.all(Array.from({length: timeline.revision + 1}, async (_, revision) => {
      const value = await fetch(`/dopame/api/pads/${id}/revisions/${revision}`).then((response) => response.json())
      return value.text
    }))
  }, padId)
  const baseRevisionIndex = revisions.findIndex((text) => {
    return text.includes('议题一') && text.includes('旧预算') && text.includes('保留项') && !text.includes('新预算')
  })
  const targetRevisionIndex = revisions.findLastIndex((text) => {
    return text.includes('议题一') && text.includes('新预算') && text.includes('保留项') && text.includes('新增议题')
  })
  assert.ok(baseRevisionIndex >= 0, 'the saved history should include the baseline text')
  assert.ok(targetRevisionIndex > baseRevisionIndex, 'the saved history should include a later edited version')
  await window.getByRole('button', {name: '打开历史版本'}).click()

  await window.getByRole('button', {name: '对比修订'}).click()
  const comparison = window.getByRole('region', {name: '历史版本对比'})
  await expect(comparison).toBeVisible()
  await window.getByLabel('基准版本').fill(String(baseRevisionIndex + 1))
  await window.getByLabel('对比版本').fill(String(targetRevisionIndex + 1))
  await window.getByRole('button', {name: '开始对比'}).click()
  const rows = comparison.getByRole('row')
  await expect(rows).toHaveCount(6)
  await expect(rows.filter({hasText: '旧预算'})).toContainText('删除')
  await expect(rows.filter({hasText: '新预算'})).toContainText('新增')
  await expect(rows.nth(4)).toContainText('未更改')
  await expect(rows.filter({hasText: '新增议题'})).toContainText('新增')
  await expect(slider).toHaveJSProperty('value', String(targetRevisionIndex))

  await comparison.getByRole('button', {name: '关闭对比'}).click()
  await expect(comparison).toBeHidden()
  await window.getByRole('button', {name: '返回实时 Pad'}).click()
  await expect(editor).toContainText('新增议题')
  await expect(slider).toHaveJSProperty('value', String(targetRevisionIndex))
})

test('previews and saves a redacted copy without changing the live Pad or its history', async ({app, acde, home}) => {
  const window = app!
  const padId = 'redacted-export-qa'
  const secret = 'alex+test@example.test / 138-0013-8000 / Project.A'
  await waitUntilPadCanBeCreated(window)
  await window.getByLabel('Pad 名称').fill(padId)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)
  await window.getByRole('textbox', {name: '文档正文'}).fill(secret)
  await window.keyboard.press('Enter')
  await window.keyboard.type('保留正文')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')

  const snapshot = () => window.locator('body').evaluate(async (_body, id) => {
    const path = '/dopame/api/pads/' + id
    const [timeline, body] = await Promise.all([
      fetch(path + '/timeslider').then((res) => res.json()),
      fetch(path + '/export/text').then((res) => res.text()),
    ])
    return {head: timeline.revision, body}
  }, padId)
  await expect.poll(async () => (await snapshot()).body).toContain('保留正文')
  const original = await snapshot()
  assert.ok(original.body.includes(secret))

  await window.getByRole('button', {name: '导入/导出'}).click()
  await expect(window.locator('#export-panel')).toHaveCSS('transform', 'none')
  await window.getByRole('button', {name: '导出纯文本', exact: true}).click()
  const redact = window.getByRole('button', {name: '制作脱敏副本'})
  const preview = window.locator('#export-preview')
  await expect(preview).toContainText(secret)
  await redact.click()
  await expect(preview).toContainText('[已脱敏] / [已脱敏] / Project.A')
  const save = window.getByRole('button', {name: '保存脱敏 TXT'})
  const terms = window.getByLabel('自定义词（每行一个）')
  const refresh = window.getByRole('button', {name: '更新脱敏预览'})
  await terms.fill('Project.A')
  await expect(save).toBeDisabled()
  await expect(preview).toBeHidden()
  await refresh.click()
  await expect(preview).toContainText('[已脱敏] / [已脱敏] / [已脱敏]')
  await expect(preview).toContainText('保留正文')
  await expect(window.locator('#export-status')).toHaveText('已替换 3 处。请核对预览。')
  const target = join(home, 'redacted.txt')
  await acde.chooseSaveFile(target)
  await save.click()
  await expect.poll(async () => readFile(target, 'utf8').catch(() => '')).toBe(
    original.body.replace(secret, '[已脱敏] / [已脱敏] / [已脱敏]'),
  )
  assert.deepEqual(await snapshot(), original)
  await window.getByRole('button', {name: '关闭导入导出'}).click()
  await expect(window.locator('#export-panel')).toBeHidden()

  await window.getByRole('button', {name: '打开历史版本'}).click()
  const exportGate = window.locator('#redaction-qa-export-gate')
  await window.locator('body').evaluate((body) => {
    const originalFetch = window.fetch.bind(window)
    const gate = document.createElement('div')
    gate.id = 'redaction-qa-export-gate'
    gate.hidden = true
    body.append(gate)
    window.fetch = async (...args) => {
      const response = await originalFetch(...args)
      if (!new URL(String(args[0]), location.href).pathname.endsWith('/export/html')) return response
      const originalText = response.text.bind(response)
      response.text = async () => {
        const content = await originalText()
        gate.dataset.waiting = 'true'
        while (!gate.dataset.release) await new Promise((resolve) => setTimeout(resolve, 20))
        setTimeout(() => { gate.dataset.completed = 'true' }, 0)
        return content
      }
      return response
    }
  })
  await window.getByRole('button', {name: '导出此修订 HTML'}).click()
  await expect(exportGate).toHaveAttribute('data-waiting', 'true')
  await window.getByRole('button', {name: '导出此修订纯文本'}).click()
  await redact.click()
  await exportGate.evaluate((gate) => gate.setAttribute('data-release', 'true'))
  await expect(exportGate).toHaveAttribute('data-completed', 'true')
  await expect(window.getByRole('heading', {name: '脱敏 TXT 导出'})).toBeVisible()
  await expect(terms).toHaveValue('')
  await expect(preview).toContainText('[已脱敏] / [已脱敏] / Project.A')
  assert.deepEqual(await snapshot(), original)
})

test('dispatches Etherpad actions for creation, history, export and chat', {timeout: 300000}, async ({app, acde}) => {
  const window = app!
  const padId = `action-qa-${Date.now().toString(36)}`
  await waitUntilPadCanBeCreated(window)

  const created = await acde.action('etherpad', 'create_formatted_pad', {
    padId,
    text: '总管创建的议题\n* 第二项  保留空格',
    boldFirstLine: true,
    listType: 'unordered',
  })
  assert.ok(created.ok, JSON.stringify(created))
  assert.equal(created.output.padId, padId)
  assert.equal(created.output.deletionTokenMustBeSaved, true)
  await acknowledgePadToken(window)
  const editor = window.locator('#editor')
  await expect(editor.locator('ul li strong')).toHaveText('总管创建的议题')
  await expect(editor.locator('ul li').nth(1)).toContainText('* 第二项')
  const lines = await window.locator('body').evaluate(async (_body, {padId, revision}) => {
    const response = await fetch(`/dopame/api/pads/${padId}/revisions/${revision - 1}?lines=1`)
    return (await response.json()).lines
  }, {padId, revision: created.output.revision})
  assert.deepEqual(lines, ['总管创建的议题', '* 第二项  保留空格'])
  const duplicate = await acde.action('etherpad', 'create_formatted_pad', {padId, text: '不应覆盖'})
  expect(duplicate).toMatchObject({error: {code: 'pad_exists'}})
  await expect(editor.locator('ul li strong')).toHaveText('总管创建的议题')

  const compared = await acde.action('etherpad', 'compare_pad_revisions', {
    padId,
    baseRevision: 1,
    comparisonRevision: created.output.revision,
  })
  assert.ok(compared.ok)
  assert.equal(compared.output.padId, padId)
  assert.ok(compared.output.added >= 2)
  await expect(window.getByRole('region', {name: '历史版本对比'})).toBeVisible()

  const exported = await acde.action('etherpad', 'export_pad', {
    padId,
    format: 'text',
    revision: created.output.revision,
  })
  assert.ok(exported.ok)
  const exportedText = await window.locator('body').evaluate(async (_body, filename) => {
    const {fs} = await import('acde:fs')
    return (await fs.readText('downloads', filename as string)).text
  }, exported.output.filename)
  assert.match(exportedText, /总管创建的议题/)
  assert.match(exportedText, /第二项  保留空格/)

  const chat = await acde.action('etherpad', 'send_pad_chat_message', {
    padId,
    text: '来自总管动作的消息',
  })
  assert.ok(chat.ok)
  await window.getByRole('button', {name: '返回实时 Pad'}).click()
  await window.getByRole('button', {name: /打开聊天/}).click()
  await expect(window.locator('#chat-messages')).toContainText('来自总管动作的消息')

  const opened = await acde.action('etherpad', 'play_pad_history', {padId, revision: 1, endRevision: created.output.revision})
  assert.ok(opened.ok)
  assert.equal(opened.output.revision, created.output.revision)
  await expect(window.locator('#revision-preview')).toContainText('第二项')

  const readonlyPath = await window.locator('body').evaluate(async (_body, id) => {
    const response = await fetch(`/dopame/api/pads/${id}/share`)
    return '/read-only/' + (await response.json()).readOnlyId
  }, padId)
  await window.getByRole('button', {name: '返回实时 Pad'}).click()
  await window.getByRole('button', {name: '返回首页'}).click()
  await window.getByRole('textbox', {name: 'Pad 名称', exact: true}).fill(readonlyPath)
  await window.getByRole('button', {name: '打开分享链接'}).click()
  await expect(editor).toHaveAttribute('contenteditable', 'false')
  expect(await acde.action('etherpad', 'play_pad_history', {padId: padId + '-missing', revision: 1})).toHaveProperty('error')
  expect(await acde.action('etherpad', 'send_pad_chat_message', {padId, text: '应拒绝只读写入'})).toHaveProperty('error')
  await expect(editor).toHaveAttribute('contenteditable', 'false')
})

test('applies playback speed to the pending revision and remembers it after reopening', async ({app}) => {
  const window = app!
  const editor = window.locator('#editor')
  const preview = window.locator('#revision-preview')
  const slider = window.locator('#revision-slider')
  const speed = window.locator('#timeslider-speed')
  const play = window.locator('#timeslider-play')
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  await window.locator('#pad-name').fill('playback-speed-qa')
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)
  for (const [index, text] of ['First playback edit', 'Second playback edit', 'Third playback edit'].entries()) {
    await editor.fill(text)
    await expect(slider).toHaveAttribute('max', String(index + 1))
  }
  await window.getByRole('button', {name: '打开历史版本'}).click()
  await expect(preview).toHaveText('Third playback edit')
  await expect(window.getByRole('combobox', {name: '播放速度'})).toBeVisible()
  await speed.selectOption('1000')

  const {now} = await window.clock.install()
  await window.clock.pauseAt(now + 100)
  const togglePlayback = () => play.evaluate((button) => (button as HTMLButtonElement).click())
  const setSpeed = (value: string) => speed.evaluate((element, value) => {
    const select = element as HTMLSelectElement
    select.value = value
    select.dispatchEvent(new Event('change', {bubbles: true}))
  }, value)
  await togglePlayback()
  await expect(window.locator('#revision-label')).toHaveText('修订 1 / 共 4')
  await window.clock.runFor(100)
  await setSpeed('200')
  await window.clock.runFor(99)
  await expect(slider).toHaveJSProperty('value', '0')
  await window.clock.runFor(1)
  await expect(preview).toHaveText('First playback edit')

  await setSpeed('500')
  await window.clock.runFor(499)
  await expect(slider).toHaveJSProperty('value', '1')
  await togglePlayback()
  await window.clock.runFor(1000)
  await expect(slider).toHaveJSProperty('value', '1')
  await togglePlayback()
  await expect(preview).toHaveText('Second playback edit')
  await window.clock.runFor(500)
  await expect(preview).toHaveText('Third playback edit')
  await expect(play).toHaveAttribute('aria-label', '播放修订')
  await window.clock.resume()
  await window.getByRole('button', {name: '返回实时 Pad'}).click()
  await window.getByRole('button', {name: '打开历史版本'}).click()
  await expect(preview).toHaveText('Third playback edit')
  await expect(speed).toHaveJSProperty('value', '500')

  const {now: reopenedAt} = await window.clock.state()
  await window.clock.pauseAt(reopenedAt + 100)
  await play.evaluate((button) => {
    const originalFetch = window.fetch
    window.fetch = async (...args) => {
      if (!/\/revisions\/0\?/.test(args[0].toString())) return originalFetch(...args)
      const attempts = Number(button.getAttribute('data-test-first-revision-requests') || '0')
      button.setAttribute('data-test-first-revision-requests', String(attempts + 1))
      await new Promise((resolve) => setTimeout(resolve, 300))
      return originalFetch(...args)
    }
  })
  await togglePlayback()
  await expect(play).toHaveAttribute('data-test-first-revision-requests', '1')
  await togglePlayback()
  await expect(play).toHaveAttribute('aria-label', '播放修订')
  await setSpeed('1000')
  await togglePlayback()
  await expect(play).toHaveAttribute('aria-label', '暂停修订播放')
  await window.clock.runFor(300)
  await expect(window.locator('#revision-label')).toHaveText('修订 1 / 共 4')
  await expect(play).toHaveAttribute('data-test-first-revision-requests', '1')
  await window.clock.runFor(999)
  await expect(slider).toHaveJSProperty('value', '0')
  await window.clock.runFor(1)
  await expect(preview).toHaveText('First playback edit')
})

test('embeds selectable Chinese text in PDF exports', async ({app}) => {
  const window = app!
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  const fonts = await window.locator('body').evaluate(async () => {
    const name = 'pdf-chinese-font-test'
    const identity = {mapper: 'pdf-chinese-font-author', name: 'PDF test'}
    const post = {method: 'POST', headers: {'Content-Type': 'application/json'}}
    const created = await fetch('/dopame/api/pads', {...post, body: JSON.stringify({padId: name, ...identity})})
    if (!created.ok) throw new Error(`Could not create test Pad: ${created.status}`)
    const {revisionCount} = await created.json()
    const path = `/dopame/api/pads/${name}`
    const updated = await fetch(path, {
      ...post,
      method: 'PUT',
      body: JSON.stringify({baseRevision: revisionCount - 1, html: '<p>English only</p><p>中文，测试 <strong>加粗</strong></p>', ...identity}),
    })
    if (!updated.ok) throw new Error(`Could not write test Pad: ${updated.status}`)
    const response = await fetch(`${path}/export/pdf`)
    if (!response.ok) throw new Error(`Could not export the test PDF: ${response.status}`)
    const contents = new TextDecoder('latin1').decode(await response.arrayBuffer())
    return {
      latin: /\/BaseFont \/Helvetica\b/.test(contents),
      regular: /\/BaseFont \/[A-Z]+\+NotoSansSC-Regular\b/.test(contents),
      bold: /\/BaseFont \/[A-Z]+\+NotoSansSC-Bold\b/.test(contents),
      unicodeMaps: [...contents.matchAll(/\/ToUnicode \d+ 0 R/g)].length,
    }
  })
  assert.deepEqual(fonts, {latin: true, regular: true, bold: true, unicodeMaps: 2})
})

test('duplicates and deletes whole editor lines from the keyboard', async ({app}) => {
  const window = app!
  const padId = 'editor-line-shortcuts-' + Date.now().toString(36)
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  await window.getByLabel('Pad 名称').fill(padId)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)
  const editor = window.locator('#editor')
  const sync = window.locator('#sync-status')
  const select = (from: number, to: number) => editor.evaluate((area, {from, to}) => {
    const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT)
    const first = walker.nextNode()!
    const second = walker.nextNode()!
    const range = document.createRange()
    range.setStart(first, from)
    range.setEnd(second, to)
    const selection = getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
  }, {from, to})
  const stored = () => editor.evaluate(async (_element, id) => {
    const response = await fetch(`/dopame/api/pads/${id}/export/text`)
    return response.text()
  }, padId)
  await editor.click()
  await window.keyboard.type('Alpha')
  await window.keyboard.press('Enter')
  await window.keyboard.type('Beta')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await select(2, 2)
  await window.keyboard.press('Control+Shift+d')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect.poll(stored).toBe('Alpha\nBeta\nAlpha\nBeta\n')
  assert.equal(await editor.evaluate(() => getSelection()?.toString()), 'phaBe')

  await window.keyboard.press('Control+Shift+k')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect.poll(stored).toBe('Alpha\nBeta\n')
  await expect(editor).toBeFocused()

  await window.keyboard.press('Control+z')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect.poll(stored).toBe('Alpha\nBeta\nAlpha\nBeta\n')
  await window.keyboard.press('Control+y')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect.poll(stored).toBe('Alpha\nBeta\n')

  await window.keyboard.press('Control+a')
  await window.keyboard.press('Control+Shift+k')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect.poll(stored).toBe('\n')
  await expect(window.locator('#line-numbers li')).toHaveCount(1)
  await window.keyboard.type('Still editable')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect.poll(stored).toBe('Still editable\n')

  await window.keyboard.press('Control+a')
  await window.keyboard.press('Control+5')
  await expect(editor.locator('s')).toHaveText('Still editable')
  await window.keyboard.press('Control+Shift+l')
  await expect(editor.locator('ul > li > * s, ul > li > s')).toHaveText('Still editable')
  await window.keyboard.press('Control+Shift+n')
  await expect(editor.locator('ol li')).toHaveText('Still editable')
  await window.keyboard.press('Tab')
  await expect.poll(stored).toMatch(/\t\t.*Still editable/)
  await window.keyboard.press('Shift+Tab')
  await expect.poll(stored).toMatch(/^\t1\. Still editable\n$/)

  await window.keyboard.press('Control+s')
  await expect(window.locator('#history-panel')).toBeHidden()
  await expect(editor).toBeFocused()
  await expect.poll(() => editor.evaluate(async (_area, id) => {
    const response = await fetch(`/dopame/api/pads/${id}/timeslider`)
    return (await response.json()).savedRevisions.length
  }, padId)).toBe(1)
})

test('undo and redo preserve another window’s changes', async ({app}) => {
  const window = app!
  const padId = 'collaboration-undo'
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  await window.getByLabel('Pad 名称').fill(padId)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await acknowledgePadToken(window)
  const editor = window.locator('#editor')
  const sync = window.locator('#sync-status')
  const remoteEdit = (html: string) => editor.evaluate(async (_editor, {padId, html}) => {
    const path = `/dopame/api/pads/${padId}`
    const {revisionCount} = await fetch(path).then((response) => response.json())
    const response = await fetch(path, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({html, baseRevision: revisionCount - 1, mapper: 'another-window', name: 'Collaborator'}),
    })
    if (!response.ok) throw new Error(await response.text())
  }, {padId, html})
  await editor.click()
  await window.keyboard.type('Local')
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await remoteEdit('<p>Local remote</p>')
  await expect(editor).toContainText('remote')
  await window.getByRole('button', {name: '撤销'}).click()
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect(editor).toContainText('remote')
  await expect(editor).not.toContainText('Local')
  await remoteEdit('<p> remote latest</p>')
  await expect(editor).toContainText('latest')
  await window.getByRole('button', {name: '重做'}).click()
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect(editor).toContainText('Local')
  await expect(editor).toContainText('remote latest')
  await editor.evaluate((area) => {
    const range = document.createRange()
    const node = document.createTreeWalker(area, NodeFilter.SHOW_TEXT).nextNode()!
    range.setStart(node, 0)
    range.setEnd(node, 'Local'.length)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(range)
  })
  await window.getByRole('button', {name: '加粗'}).click()
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect(editor.locator('strong')).toHaveText('Local')
  await remoteEdit('<p><strong>Local</strong> remote latest continues</p>')
  await expect(editor).toContainText('continues')
  await window.getByRole('button', {name: '撤销'}).click()
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect(editor.locator('strong')).toHaveCount(0)
  await expect(editor).toContainText('Local')
  await expect(editor).toContainText('remote latest')

  const consecutive = await editor.evaluate(async () => {
    const local = {mapper: 'grouped-undo-local', name: 'Local'}
    const remote = {mapper: 'grouped-undo-remote', name: 'Remote'}
    const id = 'collaboration-grouped-undo'
    const path = `/dopame/api/pads/${id}`
    const write = (url: string, method: string, data: object) => fetch(url, {
      method, headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data),
    })
    const created = await write('/dopame/api/pads', 'POST', {padId: id, ...local}).then((response) => response.json())
    const batch = {baseRevision: created.revisionCount - 1, checkpoints: ['One'], html: 'One Two', saveId: 'grouped-test-save', ...local}
    const original = await write(path, 'PUT', batch).then((response) => response.json())
    const [first, last] = original.editRevisions
    const anotherEdit = await write(path, 'PUT', {baseRevision: last, html: 'One Two Three', ...remote})
      .then((response) => response.json())
    const replayed = await write(path, 'PUT', batch).then((response) => response.json())
    const stale = await write(path, 'PUT', {
      baseRevision: last, html: '', requireCurrentRevision: true, ...local,
    })
    const undone = await write(`${path}/undo`, 'POST', {
      firstRevision: first, lastRevision: last, ...local,
    })
    const value = await undone.json()

    const draftId = 'collaboration-continued-draft'
    const draftPath = `/dopame/api/pads/${draftId}`
    const started = await write('/dopame/api/pads', 'POST', {padId: draftId, ...local}).then((response) => response.json())
    const baseRevision = started.revisionCount - 1
    await write(draftPath, 'PUT', {baseRevision, html: 'Remote prefix. ', ...remote})
    const saved = await write(draftPath, 'PUT', {baseRevision, html: 'Draft text.', ...local})
      .then((response) => response.json())
    const continued = await write(draftPath, 'PUT', {
      baseRevision: saved.revisionCount - 1,
      draft: {html: 'Draft text.', rebase: saved.rebase},
      html: 'Draft text. Continued.',
      ...local,
    }).then((response) => response.json())
    return {
      revisions: original.editRevisions, repeated: replayed.editRevisions,
      replayHead: replayed.revisionCount, remoteHead: anotherEdit.revisionCount,
      staleRejected: !stale.ok, undone: undone.ok, text: value.html,
      continued: continued.html,
    }
  })
  assert.equal(consecutive.revisions[1], consecutive.revisions[0] + 1)
  assert.deepEqual(consecutive.repeated, consecutive.revisions)
  assert.equal(consecutive.replayHead, consecutive.remoteHead)
  assert.equal(consecutive.staleRejected, true)
  assert.equal(consecutive.undone, true)
  assert.match(consecutive.text, /Three/)
  assert.doesNotMatch(consecutive.text, /One|Two/)
  assert.match(consecutive.continued, /Remote prefix\.\s*Draft text\. Continued\./)

  // Both commands execute before the 180 ms save timer fires.
  await editor.evaluate((area) => {
    const range = document.createRange()
    const text = document.createTreeWalker(area, NodeFilter.SHOW_TEXT).nextNode()!
    range.setStart(text, 0)
    range.setEnd(text, 'Local'.length)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(range)
    for (const command of ['bold', 'underline']) {
      document.querySelector<HTMLButtonElement>(`[data-command="${command}"]`)!.click()
    }
  })
  await expect(sync).toHaveAttribute('data-state', 'ready')
  await expect(editor.locator('strong u, u strong')).toHaveText('Local')
  await remoteEdit('<p><strong><u>Local</u></strong> remote latest continues shared</p>')
  await expect(editor).toContainText('shared')
  await window.getByRole('button', {name: '撤销'}).click()
  await expect(editor.locator('u')).toHaveCount(0)
  await expect(editor.locator('strong')).toHaveText('Local')
  await window.getByRole('button', {name: '撤销'}).click()
  await expect(editor.locator('strong')).toHaveCount(0)
  await expect(editor).toContainText('remote latest continues shared')
  await window.getByRole('button', {name: '重做'}).click()
  await expect(editor.locator('strong')).toHaveText('Local')
  await window.getByRole('button', {name: '重做'}).click()
  await expect(editor.locator('strong u, u strong')).toHaveText('Local')
  await expect(editor).toContainText('remote latest continues shared')
})
