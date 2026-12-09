import {Marked} from 'marked'

const safeUrl = (value) => {
  try { return ['http:', 'https:', 'mailto:'].includes(new URL(value, 'https://example.invalid/').protocol) }
  catch { return false }
}

const markdownParser = new Marked({
  breaks: true,
  renderer: {
    html({text, block}) {
      if (/^<\/?u>$/i.test(text)) return text.toLowerCase()
      const escaped = escapeHtml(text)
      return block ? `<p>${escaped}</p>` : escaped
    },
    heading({tokens}) {
      return `<p><strong>${this.parser.parseInline(tokens)}</strong></p>`
    },
    link({href, tokens}) {
      const label = this.parser.parseInline(tokens)
      const decoded = decodeEntities(href)
      if (!safeUrl(decoded)) return label
      const escapedUrl = escapeHtml(decoded).replaceAll('"', '&quot;')
      return `<a href="${escapedUrl}">${label}</a>`
    },
    image({text}) { return escapeHtml(decodeEntities(text)) },
    checkbox({checked}) { return checked ? '[x] ' : '[ ] ' },
  },
})

function decodeEntities(text) {
  // Escape tag delimiters while letting the parser decode character references once.
  const source = text.replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return new DOMParser().parseFromString(`<body>${source}</body>`, 'text/html').body.textContent
}

export function markdownToHtml(markdown) {
  const html = markdownParser.parse(markdown, {async: false})
  const body = new DOMParser().parseFromString(html, 'text/html').body
  // Marked pretty-prints lists. Etherpad's whitespace-preserving importer
  // would otherwise treat those formatting newlines as empty list items.
  for (const container of [body, ...body.querySelectorAll('ul, ol, li')]) {
    for (const node of [...container.childNodes]) {
      if (node.nodeType === 3 && node.nodeValue.includes('\n') && !node.nodeValue.trim()) node.remove()
    }
  }
  return body.innerHTML
}

function escapeMarkdownText(value) {
  return escapeHtml(value).replace(/([\\`*_\[\]#!|~])/g, '\\$1')
    .replace(/^(\s*)([-+]|\d+\.|\d+\))(?=\s|$)/gm, (_, space, marker) =>
      space + marker.slice(0, -1) + '\\' + marker.slice(-1))
}

function escapeHtml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function inlineMarkdown(node) {
  if (node.nodeType === 3) return escapeMarkdownText(node.nodeValue || '')
  if (node.nodeType !== 1) return ''

  const element = node
  const children = () => [...element.childNodes].map(inlineMarkdown).join('')
  switch (element.tagName) {
    case 'BR': return '  \n'
    case 'B':
    case 'STRONG': return `**${children()}**`
    case 'EM':
    case 'I': return `*${children()}*`
    case 'S':
    case 'STRIKE':
    case 'DEL': return `~~${children()}~~`
    case 'U': return `<u>${children()}</u>`
    case 'A': {
      const label = children()
      const href = element.getAttribute('href') || ''
      return safeUrl(href) ? `[${label}](<${href.replaceAll('\\', '%5C').replaceAll('<', '%3C').replaceAll('>', '%3E').replaceAll('\n', '%0A')}>)` : label
    }
    case 'CODE': return `\`${(element.textContent || '').replaceAll('`', '\\`')}\``
    default: return children()
  }
}

function listMarkdown(list, indent = '') {
  const ordered = list.tagName === 'OL'
  const first = Number(list.getAttribute('start') || 1)
  const lines = []
  let index = 0

  for (const item of list.children) {
    if (item.tagName === 'UL' || item.tagName === 'OL') {
      lines.push(listMarkdown(item, indent + ' '.repeat(ordered ? `${first + Math.max(0, index - 1)}. `.length : 2)))
      continue
    }
    if (item.tagName !== 'LI') continue
    const nestedLists = [...item.children].filter((child) => child.tagName === 'UL' || child.tagName === 'OL')
    const inlineNodes = [...item.childNodes].filter((child) => !nestedLists.includes(child))
    const content = inlineNodes.map(inlineMarkdown).join('').trim()
    const marker = ordered ? `${first + index}. ` : '- '
    const continuation = indent + ' '.repeat(marker.length)
    lines.push(indent + marker + content.replaceAll('\n', '\n' + continuation))
    for (const nested of nestedLists) lines.push(listMarkdown(nested, continuation))
    index++
  }
  return lines.join('\n')
}

function blockMarkdown(node) {
  if (node.nodeType === 3) return (node.nodeValue || '').trim()
  if (node.nodeType !== 1) return ''

  const element = node
  if (element.tagName === 'UL' || element.tagName === 'OL') return listMarkdown(element)
  if (element.tagName === 'SCRIPT' || element.tagName === 'STYLE') return ''
  if (element.tagName === 'PRE') {
    const code = element.querySelector('code') || element
    return `\`\`\`\n${code.textContent || ''}\n\`\`\``
  }
  if (element.tagName === 'BLOCKQUOTE') {
    const quote = [...element.childNodes].map(blockMarkdown).filter(Boolean).join('\n\n')
    return quote.split('\n').map((line) => `> ${line}`).join('\n')
  }
  if (/^H[1-6]$/.test(element.tagName)) {
    const level = Number(element.tagName.slice(1))
    return `${'#'.repeat(level)} ${[...element.childNodes].map(inlineMarkdown).join('').trim()}`
  }
  return [...element.childNodes].map(inlineMarkdown).join('').trim()
}

export function htmlToMarkdown(html) {
  if (typeof html !== 'string') throw new TypeError('HTML content must be text')
  const document = new DOMParser().parseFromString(html, 'text/html')
  const blocks = []
  let line = ''
  const flush = () => {
    if (line.trim()) blocks.push(line.trim())
    line = ''
  }
  for (const node of document.body.childNodes) {
    if (/^(?:P|DIV|H[1-6]|UL|OL|PRE|BLOCKQUOTE|SCRIPT|STYLE)$/.test(node.tagName)) {
      flush()
      const block = blockMarkdown(node)
      if (block) blocks.push(block)
    } else if (node.tagName === 'BR') {
      flush()
    } else {
      line += inlineMarkdown(node)
    }
  }
  flush()
  return blocks.join('\n\n')
}
