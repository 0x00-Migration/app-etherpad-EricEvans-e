import {expect, test} from 'acdev/test'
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
})
