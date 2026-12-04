'use strict'

const {createHash, randomBytes, timingSafeEqual} = require('node:crypto')

const tokenPattern = /^[a-f0-9]{64}$/
const editKeyRecord = (padId) => `dopame:shared-edit-key:${padId}`

function createSharedAccess({db, pads, readOnlyManager}) {
  return {
    authorMapper(token) {
      if (typeof token !== 'string' || !tokenPattern.test(token)) return null
      return `shared-${createHash('sha256').update(token).digest('hex')}`
    },
    async issueEditKey(padId) {
      const key = randomBytes(32).toString('hex')
      await db.set(editKeyRecord(padId), key)
      return key
    },
    async existingEditKey(padId) {
      return db.get(editKeyRecord(padId))
    },
    async canAccess(padId, method, {editKey, readOnlyId}) {
      if (!await pads.doesPadExist(padId)) return false
      if (readOnlyId) return method === 'GET' && await readOnlyManager.getPadId(readOnlyId) === padId
      if (typeof editKey !== 'string' || !tokenPattern.test(editKey)) return false
      const expected = await db.get(editKeyRecord(padId))
      return typeof expected === 'string' && tokenPattern.test(expected) &&
        timingSafeEqual(Buffer.from(editKey, 'hex'), Buffer.from(expected, 'hex'))
    },
  }
}

module.exports = {createSharedAccess}
