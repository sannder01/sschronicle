import test from 'node:test'
import assert from 'node:assert/strict'
import { FORMS } from '../components/matter/forms/index.js'
import { SAMPLES as SHOWN } from '../components/matter/forms/samples.js'
import {
  boardRows,
  byNeed,
  diaryBook,
  habitWave,
  labFlask,
  mapStars,
  monthRelief,
  officeRoom,
  skyStars,
  towerDays,
} from '../components/matter/numbers.js'
import { LOOKS, lookFor } from '../components/matter/looks.js'

// invented numbers, the kind each space passes to the scene
export const SAMPLES = {
  home: [{}, { records: 0, today: 0 }, { records: 90000, today: 400 }],
  tasks: [
    {},
    { tasks: [{ id: 5, column: 1, weight: 3, hot: true }], done: 2 },
    {
      tasks: Array.from({ length: 160 }, (_, i) => ({
        id: i + 1,
        column: i % 5,
        weight: (i % 3) + 1,
      })),
      done: 40,
    },
  ],
  habits: [
    { days: [], now: 0 },
    { days: [null, 0, 1, 0.5], now: 0.5 },
    { days: Array(60).fill(1), now: 1, narrow: true },
  ],
  schedule: [
    { rows: [{ text: '04:07', hot: true }] },
    { rows: [{ text: '23:59' }, { text: '47:59', hot: true }], narrow: true },
    { rows: [{ text: '08:00' }, { text: '6', hot: true }] },
  ],
  calendar: [
    { days: Array.from({ length: 42 }, (_, i) => ({ load: i * 3, today: i === 9, out: i > 36 })) },
  ],
  notes: [{ ratio: 0.4 }, { ratio: 3.9 }],
  diary: [
    { share: 0, written: false },
    { share: 1, written: true, turn: 1 },
  ],
  learning: [
    { stars: [{ id: 1, x: 0, y: 0, state: 'done' }], links: [[1, 2]] },
    {
      stars: Array.from({ length: 300 }, (_, i) => ({ id: i + 1, x: i % 20, y: i / 20 })),
      links: Array.from({ length: 299 }, (_, i) => [i + 1, i + 2]),
    },
  ],
  focus: [{}, { total: 1500, left: 0 }, { total: 5700, left: 5700 }, { total: 300, left: 12 }],
}

for (const [name, shape] of Object.entries(FORMS))
  test(`matter: the form "${name}" always uses exactly the cubes it is given`, () => {
    for (const data of [{}, SHOWN[name] || {}, ...(SAMPLES[name] || [])])
      for (const count of [900, 1500, 4000]) {
        const form = shape.build(count, data)
        assert.equal(form.count, count)
        assert.equal(form.pos.length, count * 4)
        assert.ok(form.used > 0 && form.used <= count, `${name}: ${form.used} of ${count}`)
        for (const list of [form.pos, form.scl, form.rot])
          assert.ok(list.every(Number.isFinite), `${name}: a number is missing`)
        for (let i = 0; i < count; i++) {
          const q = Math.hypot(...form.rot.slice(i * 4, i * 4 + 4))
          assert.ok(Math.abs(q - 1) < 0.01, `${name}: cube ${i} is not turned by a unit quaternion`)
        }
      }
  })

test('matter: one second moves one cube of the hourglass', () => {
  const upstairs = (left) => {
    const form = FORMS.focus.build(4000, { total: 1500, left })
    let above = 0
    for (let i = 0; i < form.used; i++) if (form.group[i] === 1 && form.pos[i * 4 + 1] > 0) above++
    return above
  }
  assert.equal(upstairs(1500) - upstairs(1499), 1)
  assert.equal(upstairs(700) - upstairs(690), 10)
  assert.equal(upstairs(0), 0)
})

test('matter: the crystal grows with the records', () => {
  const size = (records) => FORMS.home.build(4000, { records, today: 0 }).fitTo
  assert.ok(size(3000) > size(1200) && size(1200) > size(300))
})

test('matter: a habit day is the share that was kept, a day off is not a miss', () => {
  const habit = (days, logs, start = '2026-01-01') => ({
    today: '2026-03-15', // a Sunday
    start_date: start,
    frequency: days ? 'custom' : 'daily',
    days,
    logs: logs.map((logged_at) => ({ logged_at, completed: true })),
  })
  const { days, now } = habitWave(
    [habit(null, ['2026-03-13', '2026-03-15']), habit([0, 1, 2, 3, 4], ['2026-03-13'])],
    4,
  )
  assert.deepEqual(days, [0, 1, 0, 1])
  assert.equal(now, 1)
  assert.deepEqual(habitWave([habit([0], [])], 2).days, [null, null])
  assert.deepEqual(habitWave([habit(null, [], '2026-03-15')], 3).days, [null, null, 0])
  assert.deepEqual(habitWave([]), { days: [], now: 0 })
})

test('matter: the station board counts to the next start', () => {
  const texts = (...args) => boardRows(...args).map((row) => row.text)
  assert.deepEqual(texts({ start_min: 645 }, 0, 484), ['10:45', '2:41'])
  assert.deepEqual(texts({ start_min: 540 }, 1, 1380), ['09:00', '10:00'])
  assert.deepEqual(texts({ start_min: 540 }, 3, 60), ['09:00', '3'])
  assert.deepEqual(texts(undefined, 0, 247), ['04:07'])
})

test('matter: the relief gets loads and dates only, no titles', () => {
  const shape = monthRelief(['2026-02-28', '2026-03-01'], {
    month: '2026-03-01',
    today: '2026-03-01',
    tasksOn: (day) =>
      day === '2026-03-01' ? [{ title: 'x' }, { title: 'y', completed: true }] : [],
    entriesOn: () => 0,
  })
  assert.deepEqual(shape.days, [
    { load: 0, out: true, today: false },
    { load: 1.3, out: false, today: true },
  ])
})

test('matter: the diary book is as thick as the year behind', () => {
  assert.deepEqual(diaryBook('2026-01-01', false), { share: 0, written: false, turn: 0 })
  assert.equal(diaryBook('2026-12-31', true).share, 1)
  assert.notEqual(diaryBook('2026-05-05').turn, diaryBook('2026-05-06').turn)
})

test('matter: a topic is next when all before it is mastered, and titles stay home', () => {
  const nodes = [
      { id: 1, status: 'mastered', title: 'x' },
      { id: 2, status: 'not_started', title: 'y' },
      { id: 3, status: 'not_started', title: 'z', parent_id: 2 },
      { id: 4, status: 'review', title: 'w' },
    ],
    edges = [
      { from_id: 1, to_id: 2 },
      { from_id: 2, to_id: 3 },
    ]
  const { stars, links } = mapStars(nodes, edges, new Map([[1, { x: 5, y: 10 }]]))
  assert.deepEqual(
    stars.map((star) => star.state),
    ['done', 'next', 'wait', 'now'],
  )
  assert.deepEqual(stars[0], { id: 1, x: 5, y: 14, state: 'done' })
  assert.deepEqual(links, [
    [1, 2],
    [2, 3],
    [2, 3],
  ])
  const sky = skyStars([
    { title: 'x', stats: { nodes: 40, mastered: 20 } },
    { stats: { nodes: 2 } },
  ])
  assert.equal(sky.stars.length, 18)
  assert.equal(sky.stars.filter((star) => star.state === 'done').length, 8)
  assert.ok(!JSON.stringify([stars, sky]).includes('title'))
})

test('matter: a tower tells kept, missed and coming days apart', () => {
  const attempt = { start_date: '2026-03-01', duration: 6 },
    stats = { today: '2026-03-04', current_day: 4, successful_days: 2 }
  // two of three days were kept, but nobody said which: the marks are needed
  assert.equal(towerDays(attempt, stats), null)
  // one day is missing: today is still open, or an earlier day was missed
  assert.equal(towerDays(attempt, { ...stats, successful_days: 3 }), null)
  const ended = { today: '2026-03-20', current_day: 6, successful_days: 5 }
  assert.equal(towerDays(attempt, ended), null)
  const entries = [
    { entry_date: '2026-03-01', status: 'success' },
    { entry_date: '2026-03-02', status: 'failed' },
    { entry_date: '2026-03-03', status: 'success' },
  ]
  assert.equal(towerDays(attempt, stats, entries), 'dmdt..')
  const kept = ['01', '02', '03'].map((day) => ({
    entry_date: `2026-03-${day}`,
    status: 'success',
  }))
  assert.equal(towerDays(attempt, { ...stats, successful_days: 3 }, kept), 'dddt..')
  assert.equal(towerDays(attempt, { ...stats, successful_days: 4 }), 'dddd..')
  const before = { today: '2026-02-20', current_day: 0, successful_days: 0 }
  assert.equal(towerDays(attempt, before), '......')
})

test('matter: the flask fills with published experiments, drafts bubble', () => {
  assert.deepEqual(labFlask(0, 0), { level: 0.08, bubbles: 0 })
  assert.deepEqual(labFlask(0, 3), { level: 0.2, bubbles: 3 })
  assert.deepEqual(labFlask(2, 2), { level: 0.55, bubbles: 2 })
  assert.equal(labFlask(5, 0).level, 0.9)
})

test('matter: people of the office keep their desks, finished work is counted', () => {
  const seen = new Map(),
    team = [
      { id: 'a', state: 'working', name: 'x' },
      { id: 'b', state: 'waiting', name: 'y' },
    ]
  assert.deepEqual(officeRoom(team, seen), {
    agents: [
      { id: 1, state: 'working', colour: 0 },
      { id: 2, state: 'waiting', colour: 1 },
    ],
    done: 0,
  })
  const later = officeRoom(
    [
      { id: 'c', state: 'working' },
      { id: 'a', state: 'idle' },
    ],
    seen,
  )
  assert.deepEqual(later, {
    agents: [
      { id: 3, state: 'working', colour: 2 },
      { id: 1, state: 'idle', colour: 0 },
    ],
    done: 1,
  })
  assert.deepEqual(
    byNeed([{ state: 'idle' }, { state: 'working' }, { state: 'waiting' }]).map((a) => a.state),
    ['waiting', 'working', 'idle'],
  )
})

// WCAG contrast of the words on every space's paper
const channel = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const light = (hex) => {
  const [r, g, b] = [1, 3, 5].map((at) => channel(parseInt(hex.slice(at, at + 2), 16) / 255))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
test('matter: accents and quiet text stay readable on every paper', () => {
  for (const [key, { l, d }] of Object.entries(LOOKS)) {
    assert.ok(contrast(l.text, l.bg) >= 4.5, `${key} light accent ${contrast(l.text, l.bg)}`)
    assert.ok(contrast(d.text, d.bg) >= 4.5, `${key} dark accent ${contrast(d.text, d.bg)}`)
    assert.ok(contrast('#55585f', l.bg) >= 4.5, `${key} light muted ${contrast('#55585f', l.bg)}`)
    assert.ok(contrast('#a5a5a6', d.bg) >= 4.5, `${key} dark muted`)
    assert.match(lookFor(key, 'dark').accent, /^#[0-9a-f]{6}$/)
  }
})
