;(function installRevisionDiff(root, factory) {
  const revisionDiff = factory()
  if (typeof module === 'object' && module.exports) module.exports = revisionDiff
  else root.etherpadRevisionDiff = revisionDiff
})(globalThis, () => {
  const maxDiagonalSteps = 120_000

  const linesOf = (type, lines) => lines.map((text) => ({type, text}))

  function backtrack(trace, before, after) {
    let x = before.length
    let y = after.length
    const operations = []

    for (let distance = trace.length - 1; distance > 0; distance--) {
      const previous = trace[distance]
      const diagonal = x - y
      const previousDiagonal = diagonal === -distance ||
        (diagonal !== distance && (previous.get(diagonal - 1) ?? -1) < (previous.get(diagonal + 1) ?? -1))
        ? diagonal + 1
        : diagonal - 1
      const previousX = previous.get(previousDiagonal) ?? 0
      const previousY = previousX - previousDiagonal

      while (x > previousX && y > previousY) {
        operations.push({type: 'equal', text: before[--x]})
        y--
      }
      if (x === previousX) operations.push({type: 'added', text: after[--y]})
      else operations.push({type: 'removed', text: before[--x]})
    }

    while (x > 0 && y > 0) {
      operations.push({type: 'equal', text: before[--x]})
      y--
    }
    while (x > 0) operations.push({type: 'removed', text: before[--x]})
    while (y > 0) operations.push({type: 'added', text: after[--y]})
    return operations.reverse()
  }

  function diffLines(before, after) {
    if (!Array.isArray(before) || !before.every((line) => typeof line === 'string') ||
      !Array.isArray(after) || !after.every((line) => typeof line === 'string')) {
      throw new TypeError('Revision lines must be arrays of strings')
    }

    let prefix = 0
    while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix++

    let suffix = 0
    while (suffix < before.length - prefix && suffix < after.length - prefix &&
      before[before.length - suffix - 1] === after[after.length - suffix - 1]) suffix++

    const changedBefore = before.slice(prefix, before.length - suffix)
    const changedAfter = after.slice(prefix, after.length - suffix)
    const leading = linesOf('equal', before.slice(0, prefix))
    const trailing = linesOf('equal', after.slice(after.length - suffix))
    const changedLines = new Set(changedBefore)
    if (!changedAfter.some((line) => changedLines.has(line))) {
      return leading.concat(linesOf('removed', changedBefore), linesOf('added', changedAfter), trailing)
    }

    // Myers' algorithm keeps the search small for nearby revisions.
    let visitedDiagonals = 0
    let frontier = new Map([[1, 0]])
    const trace = []
    for (let distance = 0; distance <= changedBefore.length + changedAfter.length; distance++) {
      const diagonalCount = distance + 1
      if (visitedDiagonals + diagonalCount > maxDiagonalSteps) break
      visitedDiagonals += diagonalCount
      trace.push(new Map(frontier))

      for (let diagonal = -distance; diagonal <= distance; diagonal += 2) {
        let x = diagonal === -distance ||
          (diagonal !== distance && (frontier.get(diagonal - 1) ?? -1) < (frontier.get(diagonal + 1) ?? -1))
          ? frontier.get(diagonal + 1) ?? 0
          : (frontier.get(diagonal - 1) ?? 0) + 1
        let y = x - diagonal

        while (x < changedBefore.length && y < changedAfter.length && changedBefore[x] === changedAfter[y]) {
          x++
          y++
        }
        frontier.set(diagonal, x)

        if (x >= changedBefore.length && y >= changedAfter.length) {
          return leading.concat(backtrack(trace, changedBefore, changedAfter), trailing)
        }
      }
    }
    throw new RangeError('Revision differences exceed the comparison limit')
  }

  return {diffLines}
})
