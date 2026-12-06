;(() => {
  const emailPattern = /(?<![\w.!#$%&'*+/=?^_\x60{|}~-])[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?![\w-]|\.[a-z0-9])/gi
  const mobilePattern = /(?<![0-9])(?:(?:\+86|0086|86)[ -]?)?1[3-9][0-9][ -]?[0-9]{4}[ -]?[0-9]{4}(?![0-9])/g

  function redactText(source, {emails = false, mobiles = false, terms = ''}, marker = '[REDACTED]') {
    let matchEnds
    const addMatch = (start, end) => {
      matchEnds ??= new Uint32Array(source.length)
      matchEnds[start] = Math.max(matchEnds[start], end)
    }

    for (const [enabled, pattern] of [[emails, emailPattern], [mobiles, mobilePattern]]) {
      if (!enabled) continue
      for (const match of source.matchAll(pattern)) addMatch(match.index, match.index + match[0].length)
    }
    for (const term of new Set(terms.split(/\r\n?|\n/).map((line) => line.trim()).filter(Boolean))) {
      for (let start = source.indexOf(term); start !== -1; start = source.indexOf(term, start + 1)) {
        addMatch(start, start + term.length)
      }
    }
    if (!matchEnds) return {text: source, count: 0}

    // Merge overlapping matches from all rules before replacing the original text.
    const parts = []
    let count = 0
    let copiedThrough = 0
    for (let start = 0; start < matchEnds.length; start++) {
      if (!matchEnds[start]) continue
      let end = matchEnds[start]
      for (let inside = start + 1; inside < end; inside++) end = Math.max(end, matchEnds[inside])
      parts.push(source.slice(copiedThrough, start), marker)
      copiedThrough = end
      start = end - 1
      count++
    }
    parts.push(source.slice(copiedThrough))
    return {text: parts.join(''), count}
  }

  const api = {redactText}
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else globalThis.etherpadRedactedExport = api
})()
