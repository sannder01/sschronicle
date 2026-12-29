import test from 'node:test'
import assert from 'node:assert/strict'
import { validateDoneDate, validateTimetableEntry } from '../lib/timetable.js'
import { validateDayPlan } from '../lib/day-plans.js'
import { lessonOf } from '../components/schedule/timetable-shape.js'

const validEntry = {
  weekday: 1,
  start_min: 540,
  end_min: 600,
  title: 'Mathematics',
}

test('timetable validation accepts defaults and every weekday', () => {
  assert.deepEqual(validateTimetableEntry(validEntry), {
    ...validEntry,
    kind: 'other',
    room: '',
    teacher: '',
    note: '',
    color: 'accent',
    checkable: true,
  })
  for (let weekday = 1; weekday <= 7; weekday++)
    assert.equal(validateTimetableEntry({ ...validEntry, weekday }).weekday, weekday)
})

test('timetable creation weekdays must contain one to seven distinct valid days', () => {
  for (const weekdays of [[], [1, 1], [0], [8], [1, 2, 3, 4, 5, 6, 7, 1]])
    assert.throws(() => validateTimetableEntry({ ...validEntry, weekdays, weekday: undefined }), {
      status: 400,
    })
  assert.deepEqual(
    validateTimetableEntry({
      start_min: 540,
      end_min: 600,
      title: 'Mathematics',
      weekdays: [1, 3, 5],
    }).weekdays,
    [1, 3, 5],
  )
})

test('timetable times require five minute steps, bounds, and end after start', () => {
  for (const [field, values] of [
    ['start_min', [-5, 1440, 542, 540.5, '540']],
    ['end_min', [0, 1445, 603, 600.5, '600']],
  ])
    for (const value of values)
      assert.throws(() => validateTimetableEntry({ ...validEntry, [field]: value }), {
        status: 400,
      })
  for (const [start_min, end_min] of [
    [600, 600],
    [605, 600],
  ])
    assert.throws(() => validateTimetableEntry({ ...validEntry, start_min, end_min }), {
      status: 400,
    })
})

test('timetable text fields enforce their length limits', () => {
  for (const [field, max] of [
    ['title', 120],
    ['room', 60],
    ['teacher', 80],
    ['note', 500],
  ])
    assert.throws(() => validateTimetableEntry({ ...validEntry, [field]: 'x'.repeat(max + 1) }), {
      status: 400,
    })
})

test('timetable kind and color accept only supported values', () => {
  for (const kind of ['study', 'work', 'sport', 'food', 'rest', 'other'])
    assert.equal(validateTimetableEntry({ ...validEntry, kind }).kind, kind)
  for (const color of [
    'accent',
    'blue',
    'indigo',
    'teal',
    'green',
    'orange',
    'red',
    'pink',
    'graphite',
  ])
    assert.equal(validateTimetableEntry({ ...validEntry, color }).color, color)
  assert.throws(() => validateTimetableEntry({ ...validEntry, kind: 'unknown' }), { status: 400 })
  assert.throws(() => validateTimetableEntry({ ...validEntry, color: 'purple' }), { status: 400 })
})

test('done date must match the entry weekday and stay in the local date window', () => {
  const now = new Date('2026-11-21T12:00:00Z') // Saturday
  assert.equal(validateDoneDate('2026-11-21', 6, 'UTC', now), '2026-11-21')
  assert.equal(validateDoneDate('2026-11-22', 7, 'UTC', now), '2026-11-22')
  assert.equal(validateDoneDate('2026-10-22', 4, 'UTC', now), '2026-10-22')
  const nearMidnight = new Date('2026-11-21T23:30:00Z')
  assert.equal(validateDoneDate('2026-11-23', 1, 'Pacific/Kiritimati', nearMidnight), '2026-11-23')
  assert.throws(() => validateDoneDate('2026-11-23', 1, 'UTC', nearMidnight), { status: 400 })
  assert.equal(
    validateDoneDate('2026-11-22', 7, 'Pacific/Kiritimati', new Date('2026-11-21T12:00:00Z')),
    '2026-11-22',
  )
  for (const [day, weekday] of [
    ['2026-11-21', 5], // wrong weekday
    ['2026-10-21', 3], // 31 days in the past
    ['2026-11-23', 1], // 2 days in the future
    ['not-a-date', 6],
  ])
    assert.throws(() => validateDoneDate(day, weekday, 'UTC', now), { status: 400 })
})

test('timetable partial updates validate supplied fields and reject empty patches', () => {
  assert.deepEqual(validateTimetableEntry({ title: '  Updated  ' }, true), { title: 'Updated' })
  assert.deepEqual(validateTimetableEntry({ weekday: 7, note: '' }, true), { weekday: 7, note: '' })
  assert.throws(() => validateTimetableEntry({}, true), { status: 400 })
  assert.throws(() => validateTimetableEntry({ start_min: 541 }, true), { status: 400 })
})

test('timetable checkable flag defaults to true, is optional on update and must be boolean', () => {
  assert.equal(validateTimetableEntry(validEntry).checkable, true)
  assert.equal(validateTimetableEntry({ ...validEntry, checkable: false }).checkable, false)
  assert.equal('checkable' in validateTimetableEntry({ title: 'Physics' }, true), false)
  assert.equal(validateTimetableEntry({ checkable: false }, true).checkable, false)
  for (const checkable of ['false', 0, null])
    assert.throws(() => validateTimetableEntry({ ...validEntry, checkable }), { status: 400 })
})

test('one-off items need a real date and keep the weekly limits', () => {
  const plan = { day: '2026-12-25', start_min: 540, end_min: 600, title: ' Кино ' }
  assert.deepEqual(validateDayPlan(plan), {
    day: '2026-12-25',
    start_min: 540,
    end_min: 600,
    title: 'Кино',
    kind: 'other',
    room: '',
    note: '',
    color: 'accent',
  })
  assert.deepEqual(validateDayPlan({ done: true }, true), { done: true })
  for (const bad of [{ day: '2026-02-30' }, { day: undefined }, { end_min: 540 }, { title: '' }])
    assert.throws(() => validateDayPlan({ ...plan, ...bad }), { status: 400 })
  assert.throws(() => validateDayPlan({}, true), { status: 400 })
})

test('the type of a class is the first word of its note', () => {
  const type = (note, kind = 'study') => lessonOf({ kind, note })?.value ?? null
  assert.equal(type('Лекция · GR-1'), 'lecture')
  assert.equal(type(' практика'), 'practice')
  assert.equal(type('Lab 3'), 'lab')
  assert.equal(type('Семинар'), 'seminar')
  assert.equal(type('Взять тетрадь на лекцию'), null)
  assert.equal(type(''), null)
  assert.equal(type(undefined), null)
  assert.equal(type('Практика', 'sport'), null)
})
