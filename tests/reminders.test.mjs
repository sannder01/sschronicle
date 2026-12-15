import test from 'node:test'
import assert from 'node:assert/strict'
import { reminderList } from '../lib/push.js'
import { timeLeft } from '../lib/digest.js'

test('reminder list: sorted, deduplicated, bounded', () => {
  assert.deepEqual(reminderList([0, 60, 15, 60, 1440]), [1440, 60, 15, 0])
  assert.deepEqual(reminderList([]), [])
  for (const bad of [[-1], [1.5], ['10'], [7 * 1440 + 1], 'x', null])
    assert.throws(() => reminderList(bad), /Invalid reminders/)
  assert.throws(() => reminderList([...Array(11).keys()]), /Too many reminders/)
})

test('time left reads naturally', () => {
  assert.equal(timeLeft(15), 'Через 15 мин')
  assert.equal(timeLeft(60), 'Через 1 ч')
  assert.equal(timeLeft(125), 'Через 2 ч 5 мин')
  assert.equal(timeLeft(1500, true), 'In 1 d 1 h')
  assert.equal(timeLeft(0), 'Через 1 мин')
})
