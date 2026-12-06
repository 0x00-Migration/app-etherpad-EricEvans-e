import assert from 'node:assert/strict'
import {test} from 'node:test'
import revisionDiff from '../src/revision-diff.cjs'

const {diffLines} = revisionDiff

test('keeps unchanged lines while pairing removed and added lines', () => {
  assert.deepEqual(diffLines(
    ['议题一', '旧预算', '保留项'],
    ['议题一', '新预算', '保留项', '新增议题'],
  ), [
    {type: 'equal', text: '议题一'},
    {type: 'removed', text: '旧预算'},
    {type: 'added', text: '新预算'},
    {type: 'equal', text: '保留项'},
    {type: 'added', text: '新增议题'},
  ])
})

test('represents blank lines and identical revisions', () => {
  assert.deepEqual(diffLines(['第一行', '', '第三行'], ['第一行', '第三行']), [
    {type: 'equal', text: '第一行'},
    {type: 'removed', text: ''},
    {type: 'equal', text: '第三行'},
  ])
  assert.deepEqual(diffLines(['相同', '内容'], ['相同', '内容']), [
    {type: 'equal', text: '相同'},
    {type: 'equal', text: '内容'},
  ])
  assert.deepEqual(diffLines(['Windows', 'line ending'], ['Windows', 'different ending']), [
    {type: 'equal', text: 'Windows'},
    {type: 'removed', text: 'line ending'},
    {type: 'added', text: 'different ending'},
  ])
})

test('handles empty documents and caps work on widely rewritten documents', () => {
  assert.deepEqual(diffLines([], ['新内容']), [{type: 'added', text: '新内容'}])
  assert.deepEqual(diffLines(['旧内容'], []), [{type: 'removed', text: '旧内容'}])

  const before = Array.from({length: 900}, (_, index) => `旧行 ${index}`)
  const after = Array.from({length: 900}, (_, index) => `新行 ${index}`)
  const result = diffLines(before, after)
  assert.equal(result.filter(({type}) => type === 'removed').length, before.length)
  assert.equal(result.filter(({type}) => type === 'added').length, after.length)
})

test('preserves both documents across repeated and reordered lines', () => {
  const inputs = [
    [['a', 'b', 'a'], ['a', 'a', 'b']],
    [['', 'first', '', 'last'], ['', 'new', 'last']],
    [['one', 'two', 'three'], ['three', 'one', 'two']],
  ]
  for (const [before, after] of inputs) {
    const result = diffLines(before, after)
    assert.deepEqual(result.filter(({type}) => type !== 'added').map(({text}) => text), before)
    assert.deepEqual(result.filter(({type}) => type !== 'removed').map(({text}) => text), after)
  }
})
