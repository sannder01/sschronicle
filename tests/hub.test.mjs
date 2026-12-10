import test from 'node:test'
import assert from 'node:assert/strict'
import { formatHubSummary } from '../lib/hub.js'

test('hub summary keeps the response shape, local schedule times, and failed sections null', () => {
  const result = formatHubSummary({
    today: '2026-12-10',
    tasks: { open: 2, due_today: 1, overdue: 3, done_today: 4 },
    habits: null,
    challenges: { active: 1 },
    schedule: { total: 2, done: 1 },
    scheduleNext: { title: 'Study', start_min: 545, end_min: 600 },
    learning: { maps: 1, topics: 3, mastered: 1 },
    notes: { count: 4, last: null },
    diary: { entries: 2, last_day: '2026-12-09', today_written: false },
    experiments: { published: 1, drafts: 2, last: null },
  })
  assert.deepEqual(Object.keys(result), [
    'today',
    'tasks',
    'habits',
    'challenges',
    'schedule',
    'learning',
    'notes',
    'diary',
    'experiments',
  ])
  assert.equal(result.schedule.next.start_time, '09:05')
  assert.equal(result.schedule.next.end_time, '10:00')
  assert.equal(result.habits, null)
  assert.deepEqual(result.tasks, { open: 2, due_today: 1, overdue: 3, done_today: 4 })
})
