import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {test} from 'node:test'
import {htmlToMarkdown, markdownToHtml} from '../src/markdown.js'

const etherpadRequire = createRequire(new URL('../upstream/etherpad/src/package.json', import.meta.url))
const {JSDOM} = etherpadRequire('jsdom')
const dom = new JSDOM('')
globalThis.DOMParser = dom.window.DOMParser

function parseHtml(html) {
  return new DOMParser().parseFromString(html, 'text/html')
}

test('imports Markdown emphasis, underline, links, and nested lists', () => {
  const html = markdownToHtml([
    '第一段 **加粗** *斜体* ~~删除线~~ <u>下划线</u> [安全链接](https://example.test)',
    '',
    '- 一级项目',
    '  - 嵌套项目',
    '',
    '1. 有序项目',
  ].join('\n'))
  const document = parseHtml(html)

  assert.equal(document.querySelector('strong')?.textContent, '加粗')
  assert.equal(document.querySelector('em')?.textContent, '斜体')
  assert.equal(document.querySelector('del')?.textContent, '删除线')
  assert.equal(document.querySelector('u')?.textContent, '下划线')
  assert.equal(document.querySelector('a')?.getAttribute('href'), 'https://example.test')
  assert.equal(document.querySelector('ul > li > ul > li')?.textContent, '嵌套项目')
  assert.equal(document.querySelector('ol > li')?.textContent, '有序项目')
  assert.ok([...document.querySelector('ul').childNodes].every((node) => node.nodeType === 1))
})

test('escapes raw HTML and removes unsafe Markdown links', () => {
  const html = markdownToHtml('<img src=x onerror=alert(1)>\n\n[jump](javascript:alert(1))')
  const document = parseHtml(html)

  assert.equal(document.querySelector('img'), null)
  assert.match(document.body.textContent, /<img src=x onerror=alert\(1\)>/)
  assert.equal(document.querySelector('a[href^="javascript:"]'), null)
})

test('exports Etherpad formatting and nested lists as Markdown', () => {
  const markdown = htmlToMarkdown([
    '<p>第一段 <strong>加粗</strong> <em>斜体</em> <del>删除线</del> <u>下划线</u></p>',
    '<ul><li>一级项目<ul><li>嵌套项目</li></ul></li></ul>',
    '<ol><li>有序项目</li></ol>',
    '<p>最后一段</p>',
  ].join(''))

  assert.equal(markdown, [
    '第一段 **加粗** *斜体* ~~删除线~~ <u>下划线</u>',
    '',
    '- 一级项目',
    '  - 嵌套项目',
    '',
    '1. 有序项目',
    '',
    '最后一段',
  ].join('\n'))
})

test('preserves document heading levels', () => {
  assert.equal(htmlToMarkdown('<h1>主标题</h1><h3>小节</h3>'), '# 主标题\n\n### 小节')
})

test('round-trips supported formatting and does not export unsafe links', () => {
  const markdown = htmlToMarkdown('<p><strong>标题</strong></p><p>下一行</p><p><a href="javascript:alert(1)">文本</a></p>')
  const html = markdownToHtml(markdown)
  const document = parseHtml(html)

  assert.equal(document.querySelector('strong')?.textContent, '标题')
  assert.match(document.body.textContent, /下一行/)
  assert.equal(document.querySelector('a'), null)
})
