'use strict'

module.exports = function createPadUpdateSignal() {
  const listeners = new Map()

  function notify(padId) {
    const waiting = listeners.get(padId)
    if (!waiting) return

    listeners.delete(padId)
    for (const resolve of waiting) resolve()
  }

  function subscribe(padId) {
    let resolve
    const promise = new Promise((done) => { resolve = done })
    let waiting = listeners.get(padId)
    if (!waiting) listeners.set(padId, waiting = new Set())
    waiting.add(resolve)

    let cancelled = false
    return {
      promise,
      cancel() {
        if (cancelled) return
        cancelled = true
        const active = listeners.get(padId)
        if (!active) return
        active.delete(resolve)
        if (active.size === 0) listeners.delete(padId)
      },
    }
  }

  return {notify, subscribe}
}
