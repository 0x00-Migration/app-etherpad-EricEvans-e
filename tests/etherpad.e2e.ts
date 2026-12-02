import {expect, test} from 'acdev/test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'

test('creates, formats, replays and exports a pad', {timeout: 180000}, async ({app, acde, home}) => {
  const window = app!
  const padId = `e2e-${Date.now().toString(36)}`
  await expect(window.getByRole('button', {name: '新建 Pad'})).toBeEnabled({timeout: 90000})
  await window.getByLabel('Pad 名称').fill(padId)
  await window.getByRole('button', {name: '新建 Pad'}).click()
  await expect(window.getByRole('heading', {name: padId})).toBeVisible()
  const editor = window.locator('#editor')
  await editor.click()
  await window.keyboard.type('First revision')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')

  await editor.evaluate((area) => {
    const selection = getSelection()!
    const range = document.createRange()
    range.selectNodeContents(area)
    selection.removeAllRanges()
    selection.addRange(range)
  })
  await window.getByRole('button', {name: '加粗'}).click()
  await expect(editor.locator('strong')).toHaveText('First revision')
  await editor.evaluate((area) => {
    const selection = getSelection()!
    const range = document.createRange()
    range.selectNodeContents(area)
    selection.removeAllRanges()
    selection.addRange(range)
  })
  await window.getByRole('button', {name: '无序列表'}).click()
  await expect(editor.locator('ul li')).toContainText('First revision')
  await expect(window.locator('#sync-status')).toHaveAttribute('data-state', 'ready')

  await window.getByRole('button', {name: '历史回放'}).click()
  const slider = window.locator('#revision-slider')
  await expect(window.locator('#revision-preview')).toContainText('First revision')
  await slider.focus()
  await slider.evaluate((control) => {
    const slider = control as HTMLInputElement
    slider.value = slider.min
    slider.dispatchEvent(new Event('input', {bubbles: true}))
  })
  await expect(window.locator('#revision-preview')).not.toContainText('First revision')
  await window.locator('#close-history').click()

  for (const [label, extension, pattern] of [
    ['导出 HTML', 'html', /<strong>First revision<\/strong>/],
    ['导出纯文本', 'txt', /First revision/],
  ] as const) {
    await window.getByRole('button', {name: label}).click()
    await expect(window.locator('#export-preview')).toHaveText(pattern)
    const target = join(home, `${padId}.${extension}`)
    await acde.chooseSaveFile(target)
    await window.getByRole('button', {name: '下载文件'}).click()
    await expect.poll(async () => readFile(target, 'utf8').catch(() => '')).toMatch(pattern)
    await window.locator('#close-export').click()
  }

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
})
