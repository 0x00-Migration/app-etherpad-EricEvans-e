const assert = require('node:assert/strict')
const test = require('node:test')
const {createSharedAccess} = require('../adapter/shared-access.cjs')

test('shared Pad keys authorize edits and read-only links authorize reads', async () => {
  const keys = new Map()
  const access = createSharedAccess({
    db: {get: async (id) => keys.get(id), set: async (id, value) => keys.set(id, value)},
    pads: {doesPadExist: async (id) => id === 'meeting'},
    readOnlyManager: {getPadId: async (id) => id === 'r.viewer' ? 'meeting' : null},
  })
  const key = await access.issueEditKey('meeting')
  assert.match(key, /^[a-f0-9]{64}$/)
  assert.equal(await access.canAccess('meeting', 'GET', {editKey: key}), true)
  assert.equal(await access.canAccess('meeting', 'PUT', {editKey: key}), true)
  assert.equal(await access.canAccess('meeting', 'GET', {readOnlyId: 'r.viewer'}), true)
  assert.equal(await access.canAccess('meeting', 'PUT', {readOnlyId: 'r.viewer', editKey: key}), false)
  assert.equal(await access.canAccess('meeting', 'GET', {}), false)
  assert.equal(await access.canAccess('other', 'GET', {readOnlyId: 'r.viewer'}), false)
  assert.notEqual(await access.issueEditKey('meeting'), key)
  assert.equal(await access.canAccess('meeting', 'GET', {editKey: key}), false)
})

test('a public author identifier cannot be used as the private author credential', () => {
  const access = createSharedAccess({})
  const token = 'a'.repeat(64)
  const mapper = access.authorMapper(token)
  assert.equal(access.authorMapper(token), mapper)
  assert.notEqual(access.authorMapper('b'.repeat(64)), mapper)
  assert.equal(access.authorMapper(mapper), null)
  assert.equal(access.authorMapper(null), null)
})
