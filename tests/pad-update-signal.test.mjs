import assert from 'node:assert/strict'
import {test} from 'node:test'
import createPadUpdateSignal from '../adapter/pad-update-signal.cjs'

test('notifies every listener for the changed pad', async () => {
  const updates = createPadUpdateSignal()
  const first = updates.subscribe('shared-pad')
  const second = updates.subscribe('shared-pad')

  updates.notify('shared-pad')

  await Promise.all([first.promise, second.promise])
  first.cancel()
  second.cancel()
})

test('does not notify another pad and removes cancelled listeners', async () => {
  const updates = createPadUpdateSignal()
  const current = updates.subscribe('current-pad')
  const other = updates.subscribe('other-pad')
  let otherWasNotified = false
  void other.promise.then(() => { otherWasNotified = true })

  updates.notify('current-pad')
  await current.promise
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(otherWasNotified, false)

  other.cancel()
  updates.notify('other-pad')
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(otherWasNotified, false)
})
