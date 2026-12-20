import test from 'node:test'
import assert from 'node:assert/strict'
import {
  QUESTS,
  STATS,
  XP_BY_DIFFICULTY,
  activityStreak,
  customQuestInput,
  dailyQuests,
  renderQuest,
  rerollQuest,
  statLevel,
  weakestStat,
} from '../lib/quests.js'

test('every stat has quests and every template renders in both languages', () => {
  for (const stat of STATS) assert.ok(QUESTS.filter((q) => q.stat === stat).length >= 6, stat)
  const keys = new Set()
  for (const template of QUESTS) {
    assert.ok(!keys.has(template.key), 'duplicate key ' + template.key)
    keys.add(template.key)
    for (const seed of ['a', 'b', 'c']) {
      const [quest] = dailyQuests({ userId: seed, day: '2026-12-20' })
      assert.ok(quest)
    }
    const params = Object.fromEntries(
      Object.entries(template.slots).map(([name, source]) => [
        name,
        Array.isArray(source) ? source[0] : 0,
      ]),
    )
    for (const language of ['ru', 'en']) {
      const { title, why } = renderQuest({ template: template.key, params }, language)
      assert.doesNotMatch(title, /\{\w+\}/, template.key + ' ' + language)
      assert.ok(why.length > 0)
    }
  }
})

test('daily quests are stable for a user and day, and use three different stats', () => {
  const a = dailyQuests({ userId: 'u1', day: '2026-12-20' })
  const b = dailyQuests({ userId: 'u1', day: '2026-12-20' })
  assert.deepEqual(a, b)
  assert.equal(a.length, 3)
  assert.equal(new Set(a.map((q) => q.stat)).size, 3)
  assert.deepEqual(
    a.map((q) => q.slot),
    [0, 1, 2],
  )
  for (const quest of a) assert.equal(quest.xp, XP_BY_DIFFICULTY[quest.difficulty])
  const other = dailyQuests({ userId: 'u1', day: '2026-12-21' })
  assert.notDeepEqual(
    a.map((q) => q.template),
    other.map((q) => q.template),
  )
})

test('the first daily quest trains the weakest stat', () => {
  const statXp = {
    intellect: 500,
    outlook: 300,
    spirit: 0,
    body: 200,
    discipline: 900,
    creativity: 50,
  }
  for (const day of ['2026-12-01', '2026-12-02', '2026-12-03']) {
    assert.equal(dailyQuests({ userId: 'u', day, statXp })[0].stat, 'spirit')
  }
  assert.equal(weakestStat({ ...statXp, spirit: 999 }), 'creativity')
})

test('recent templates are avoided when there is another choice', () => {
  const first = dailyQuests({ userId: 'u', day: '2026-12-20' })
  const again = dailyQuests({
    userId: 'u',
    day: '2026-12-20',
    recent: first.map((q) => q.template),
  })
  for (const quest of again) assert.ok(!first.some((q) => q.template === quest.template))
})

test('a reroll gives a new template on a stat the other slots do not use', () => {
  const [one, two, three] = dailyQuests({ userId: 'u', day: '2026-12-20' })
  const next = rerollQuest({
    userId: 'u',
    day: '2026-12-20',
    slot: 0,
    attempt: 0,
    current: one,
    others: [two, three],
  })
  assert.equal(next.slot, 0)
  assert.notEqual(next.template, one.template)
  assert.ok(![one.stat, two.stat, three.stat].includes(next.stat))
})

test('stat levels grow by 50, 100, 150… XP', () => {
  assert.equal(statLevel(0).level, 1)
  assert.equal(statLevel(49).level, 1)
  assert.equal(statLevel(50).level, 2)
  assert.equal(statLevel(149).level, 2)
  assert.equal(statLevel(150).level, 3)
  assert.equal(statLevel(300).level, 4)
  const mid = statLevel(100)
  assert.equal(mid.start, 50)
  assert.equal(mid.next, 150)
  assert.equal(mid.progress, 0.5)
})

test('streak counts back from today, or from yesterday when today is empty', () => {
  const days = ['2026-12-15', '2026-12-17', '2026-12-18', '2026-12-19']
  assert.deepEqual(activityStreak(days, '2026-12-20'), { streak: 3, best: 3 })
  assert.deepEqual(activityStreak([...days, '2026-12-20'], '2026-12-20'), { streak: 4, best: 4 })
  assert.deepEqual(activityStreak(['2026-12-10'], '2026-12-20'), { streak: 0, best: 1 })
})

test('own quests are validated', () => {
  assert.deepEqual(customQuestInput({ title: '  Прочитать главу  ', stat: 'intellect' }), {
    title: 'Прочитать главу',
    stat: 'intellect',
    difficulty: 'medium',
    note: '',
    xp: 30,
  })
  assert.equal(customQuestInput({ title: '', stat: 'intellect' }).error, 'title')
  assert.equal(customQuestInput({ title: 'x', stat: 'luck' }).error, 'stat')
  assert.equal(
    customQuestInput({ title: 'x', stat: 'body', difficulty: 'epic' }).error,
    'difficulty',
  )
  assert.equal(customQuestInput({ title: 'x'.repeat(201), stat: 'body' }).error, 'title')
})
