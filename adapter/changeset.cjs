'use strict'

// Match characters by text and formatting while ignoring author attribution.
// Retained characters keep their original authors in the Etherpad document.
function attributedCharacters(atext, pool, changeset, AttributeMap) {
  const styles = []
  for (const op of changeset.deserializeOps(atext.attribs)) {
    const attributes = AttributeMap.fromString(op.attribs, pool)
    attributes.delete('author')
    const style = attributes.toString()
    for (let i = 0; i < op.chars; i++) styles.push(style)
  }
  return styles
}

module.exports = function makePatch({base, next, pool, changeset, AttributeMap, Builder}) {
  const oldStyles = attributedCharacters(base, pool, changeset, AttributeMap)
  const newStyles = attributedCharacters(next, pool, changeset, AttributeMap)
  const oldLength = base.text.length - 1
  const newLength = next.text.length - 1
  const builder = new Builder(base.text.length)
  if (base.text === next.text) {
    // A formatting change keeps the original characters addressable for collaboration and undo.
    for (let start = 0; start < oldLength;) {
      const oldStyle = oldStyles[start]
      const newStyle = newStyles[start]
      let end = start + 1
      while (end < oldLength && oldStyles[end] === oldStyle && newStyles[end] === newStyle) end++
      const text = base.text.slice(start, end)
      if (oldStyle === newStyle) {
        builder.keepText(text)
      } else {
        const before = AttributeMap.fromString(oldStyle, pool)
        const after = AttributeMap.fromString(newStyle, pool)
        const changes = new AttributeMap(pool)
        for (const [key, value] of after) if (before.get(key) !== value) changes.set(key, value)
        for (const key of before.keys()) if (!after.has(key)) changes.set(key, '')
        builder.keepText(text, changes.toString())
      }
      start = end
    }
    return changeset.checkRep(builder.toString())
  }
  const matches = (i, j) => base.text[i] === next.text[j] && oldStyles[i] === newStyles[j]
  let prefix = 0
  while (prefix < oldLength && prefix < newLength && matches(prefix, prefix)) prefix++
  let suffix = 0
  while (suffix < oldLength - prefix && suffix < newLength - prefix && matches(oldLength - 1 - suffix, newLength - 1 - suffix)) suffix++

  builder.keepText(base.text.slice(0, prefix))
  for (const op of changeset.opsFromText('-', base.text.slice(prefix, oldLength - suffix))) {
    builder.remove(op.chars, op.lines)
  }
  let offset = 0
  const insertEnd = newLength - suffix
  for (const op of changeset.deserializeOps(next.attribs)) {
    const start = Math.max(prefix, offset)
    const end = Math.min(insertEnd, offset + op.chars)
    if (end > start) builder.insert(next.text.slice(start, end), op.attribs)
    offset += op.chars
    if (offset >= insertEnd) break
  }
  return changeset.checkRep(builder.toString())
}
