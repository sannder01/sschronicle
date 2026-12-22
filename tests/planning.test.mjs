import test from 'node:test'
import assert from 'node:assert/strict'
import { parseQuickAdd } from '../lib/quick-add.js'
import { nextDue } from '../lib/repeat.js'
import { schedule, isKnown } from '../lib/review.js'
import { seasonOf, seasonHistory } from '../lib/seasons.js'
import { buildAgenda } from '../lib/agenda.js'
import { isTodayTask } from '../lib/today.js'

const today = '2026-12-22' // a Tuesday
const folders = [
  { id: 1, name: 'Универ' },
  { id: 2, name: 'Работа и клуб' },
]
const parse = (text, extra) => {
  const { found, ...rest } = parseQuickAdd(text, { today, folders, ...extra })
  return rest
}

test('quick add reads the date, time, folder and priority', () => {
  assert.deepEqual(parse('лаба завтра 18:00 #Универ'), {
    title: 'лаба',
    due_date: '2026-12-23',
    due_time: '18:00',
    folder_id: 1,
  })
  assert.deepEqual(parse('Позвонить в деканат в пятницу в 9 утра !важно'), {
    title: 'Позвонить в деканат',
    due_date: '2026-12-25',
    due_time: '09:00',
    priority: 'high',
  })
  assert.deepEqual(parse('report by dec 30 at 6pm #работа !low'), {
    title: 'report by',
    due_date: '2026-12-30',
    due_time: '18:00',
    folder_id: 2,
    priority: 'low',
  })
})

test('quick add understands different ways to name a day', () => {
  for (const [text, date] of [
    ['x сегодня', '2026-12-22'],
    ['x послезавтра', '2026-12-24'],
    ['x через 3 дня', '2026-12-25'],
    ['x через неделю', '2026-12-29'],
    ['x 5 января', '2027-01-05'],
    ['x 25.12', '2026-12-25'],
    ['x до 01.02.2027', '2027-02-01'],
    ['x во вторник', '2026-12-29'],
    ['x next monday', '2026-12-28'],
    ['x in 2 weeks', '2027-01-05'],
  ])
    assert.deepEqual(parse(text), { title: 'x', due_date: date }, text)
})

test('quick add leaves ordinary words in the title', () => {
  for (const text of [
    'Купить хлеб',
    'Прочитать главу 5',
    'Урок в 5 классе',
    'Разобрать среднее значение',
    'Заметка #неизвестная',
    'Версия 3.14.15',
    'Сдать 31.02',
    'Понедельничный отчёт',
    'Ура!',
  ])
    assert.deepEqual(parse(text), { title: text }, text)
  assert.deepEqual(parse('завтра'), { title: 'завтра' })
  assert.deepEqual(parse('лаба завтра 18:00', { skip: ['date'] }), {
    title: 'лаба завтра',
    due_date: today,
    due_time: '18:00',
  })
})

test('quick add makes repeating tasks', () => {
  assert.deepEqual(parse('зарядка каждый день в 7:30'), {
    title: 'зарядка',
    repeat: 'daily',
    due_date: today,
    due_time: '07:30',
  })
  assert.deepEqual(parse('созвон каждую пятницу'), {
    title: 'созвон',
    repeat: 'weekly',
    due_date: '2026-12-25',
  })
  assert.deepEqual(parse('обзор каждый вторник'), {
    title: 'обзор',
    repeat: 'weekly',
    due_date: today,
  })
})

test('a repeating task comes back once and always after today', () => {
  assert.equal(nextDue('daily', '2026-12-22', today), '2026-12-23')
  assert.equal(nextDue('daily', '2026-12-10', today), '2026-12-23')
  assert.equal(nextDue('weekdays', '2026-12-25', '2026-12-25'), '2026-12-28')
  assert.equal(nextDue('weekly', '2026-12-22', today), '2026-12-29')
  assert.equal(nextDue('biweekly', '2026-12-30', today), '2027-01-13')
  // the 31st goes to the last day of a short month and comes back to the 31st
  assert.equal(nextDue('monthly', '2027-01-31', '2027-01-31', 31), '2027-02-28')
  assert.equal(nextDue('monthly', '2027-02-28', '2027-02-28', 31), '2027-03-31')
  assert.equal(nextDue('never', '2026-12-22', today), null)
})

test('cards come back later after each good answer and at once after a miss', () => {
  let card = schedule({}, 'good', today)
  assert.deepEqual([card.interval_days, card.due_on], [1, '2026-12-23'])
  card = schedule(card, 'good', card.due_on)
  assert.equal(card.interval_days, 3)
  assert.equal(isKnown(card), true)
  card = schedule(card, 'good', card.due_on)
  assert.equal(card.interval_days, 8)
  const missed = schedule(card, 'again', '2027-01-03')
  assert.deepEqual(
    [missed.interval_days, missed.reps, missed.lapses, missed.due_on],
    [0, 0, 1, '2027-01-03'],
  )
})

test('an exam pulls every card back before it', () => {
  const card = { interval_days: 20, ease: 2.5, reps: 4, lapses: 0 }
  assert.equal(schedule(card, 'good', today, '2027-01-01').interval_days, 5)
  assert.equal(schedule(card, 'easy', today, '2026-12-23').due_on, '2026-12-23')
  assert.equal(schedule(card, 'good', today, '2026-12-01').interval_days, 50)
})

test('seasons split the year and keep the finished ones', () => {
  assert.equal(seasonOf('2026-12-31').id, '2026-autumn')
  assert.equal(seasonOf('2027-01-01').id, '2027-spring')
  const { current, past } = seasonHistory(
    [
      { day: '2026-04-02', xp: 40 },
      { day: '2026-08-31', xp: 10 },
      { day: '2026-09-01', xp: 25 },
      { day: today, xp: 50 },
    ],
    today,
  )
  assert.deepEqual([current.id, current.xp, current.days_left], ['2026-autumn', 75, 9])
  assert.deepEqual(
    past.map((season) => [season.id, season.xp]),
    [
      ['2026-summer', 10],
      ['2026-spring', 40],
    ],
  )
})

test('the day is one list: the clock first, late tasks on top of the rest', () => {
  const day = buildAgenda({
    today,
    entries: [
      { id: 5, title: 'Calculus', kind: 'study', start_min: 600, end_min: 650, done: true },
    ],
    tasks: [
      { id: 1, title: 'Late', due_date: '2026-12-01', due_time: '08:00', priority: 'low' },
      { id: 2, title: 'At nine', due_date: today, due_time: '09:00', priority: 'low' },
      { id: 3, title: 'Any time', due_date: today, priority: 'high' },
      { id: 4, title: 'Done', due_date: today, priority: 'high', completed: true },
    ],
    habits: [
      { id: 7, name: 'Read', done: true },
      { id: 8, name: 'Run', done: false },
    ],
  })
  assert.deepEqual(
    day.timed.map((item) => item.title),
    ['At nine', 'Calculus'],
  )
  assert.deepEqual(
    day.anytime.map((item) => item.title),
    ['Late', 'Any time', 'Done', 'Run', 'Read'],
  )
  assert.equal(day.anytime[0].overdue, true)
})

test('"for today" means due, planned or late, and not finished', () => {
  assert.equal(isTodayTask({ due_date: today }, today), true)
  assert.equal(isTodayTask({ due_date: '2026-12-01' }, today), true)
  assert.equal(isTodayTask({ plan_date: '2026-12-20', due_date: '2027-01-10' }, today), true)
  assert.equal(isTodayTask({ due_date: '2026-12-23' }, today), false)
  assert.equal(isTodayTask({ due_date: today, completed: true }, today), false)
})
