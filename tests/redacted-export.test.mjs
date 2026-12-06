import assert from 'node:assert/strict'
import {test} from 'node:test'
import redactedExport from '../src/redacted-export.cjs'

const {redactText} = redactedExport
const marker = '[REDACTED]'

test('masks email and Chinese mobile numbers while retaining the text layout', () => {
  const source = '联系 alex+qa@example.test，手机号 +86 138-0013-8000。\r\n  保留议题\n备用 13900139000\n'
  assert.deepEqual(redactText(source, {emails: true, mobiles: true}, marker), {
    text: '联系 [REDACTED]，手机号 [REDACTED]。\r\n  保留议题\n备用 [REDACTED]\n',
    count: 3,
  })
})

test('applies enabled categories and keeps unrecognized number formats', () => {
  const source = 'A@sub.example.test; 138 0013 8000; 021-55551234; 9138001380007; 138\n00138000'
  assert.deepEqual(redactText(source, {emails: false, mobiles: true}, marker), {
    text: 'A@sub.example.test; [REDACTED]; 021-55551234; 9138001380007; 138\n00138000',
    count: 1,
  })
})

test('matches custom terms literally and masks overlapping spans once', () => {
  assert.deepEqual(redactText('旧.预算：abcde，a@example.test，aXb。', {
    emails: true,
    terms: ' 旧.预算 \r\nabc\nbcd\nabc\nexample.test\na.b\n\n',
  }, marker), {
    text: '[REDACTED]：[REDACTED]e，[REDACTED]，aXb。',
    count: 3,
  })
})

test('preserves an empty or unmatched copy', () => {
  assert.deepEqual(redactText('', {emails: true, mobiles: true}, marker), {text: '', count: 0})
  assert.deepEqual(redactText('  普通正文\n', {terms: '其他词'}, marker), {text: '  普通正文\n', count: 0})
})
