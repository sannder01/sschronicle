import { addDays } from '@/lib/dates'
import { habitStats, isScheduled } from '@/lib/habits'

// [name, remark, colour, days (null: every day), started days ago, days without a mark, run up to yesterday, done today]
const HABITS = [
  ['Пить воду утром', 'Стакан сразу после подъёма', '#3f7fb5', null, 74, [], 73, true],
  ['Читать 20 минут', 'Любая книга, кроме учебника', '#b5733a', null, 40, [22, 31], 21, false],
  ['Зарядка', '', '#4f8a5b', [0, 1, 2, 3, 4], 60, [18, 26, 39], 15, false],
  ['Слова на английском', '10 новых слов', '#7a5aa6', null, 12, [6], 5, true],
  ['Гулять до моря', 'Хотя бы полчаса', '#2f8a8a', [1, 3, 5], 33, [9], 8, false],
  ['Рисовать в блокноте', '', '#b5483a', null, 20, [1, 2, 3, 4, 5, 7], 0, false],
  ['Лечь до полуночи', '', '#4a5a8a', null, 3, [], 2, false],
]
const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x))

export default function habits({ db, serve, refuse, today, id }) {
  const start = today()
  db.habits = HABITS.map(([name, description, color, days, age, missed, , done], i) => {
    const key = i + 1
    const logs = []
    for (let ago = done ? 0 : 1; ago < age; ago++) {
      const day = addDays(start, -ago)
      if (missed.includes(ago) || (days && !days.includes((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7))) continue
      logs.push({ id: id(), habit_id: key, user_id: 'demo', logged_at: day, completed: true, updated_at: `${day}T08:00:00.000Z` })
    }
    return {
      id: key, user_id: 'demo', name, description, frequency: days ? 'custom' : 'daily', days: days ?? [0, 1, 2, 3, 4, 5, 6], color, sort_order: i, timezone: db.profile.settings.timezone,
      start_date: addDays(start, -age), created_at: `${addDays(start, -age)}T08:00:00.000Z`, updated_at: `${start}T00:00:00.000Z`, logs,
    }
  })
  const find = (key) => db.habits.find((h) => h.id === Number(key)) ?? refuse(404)
  const check = (body) => {
    const name = String(body.name ?? '').trim()
    if (!name || name.length > 160) refuse(400, 'Invalid name.', 'VALIDATION_ERROR')
    if (body.frequency === 'custom' && !body.days?.length) refuse(400, 'Invalid days.', 'VALIDATION_ERROR')
    return { name, description: body.description ?? '', frequency: body.frequency, days: body.frequency === 'custom' ? [...body.days].sort() : [0, 1, 2, 3, 4, 5, 6], color: body.color ?? '#007aff' }
  }
  const mark = ({ id: key, body }) => {
    const habit = find(key)
    if (body.date > today() || body.date < habit.start_date || (body.completed && !isScheduled(habit, body.date))) refuse(400, 'Invalid date.', 'VALIDATION_ERROR')
    let log = habit.logs.find((l) => l.logged_at === body.date)
    if (!log) habit.logs.unshift((log = { id: id(), habit_id: habit.id, user_id: 'demo', logged_at: body.date }))
    Object.assign(log, { completed: body.completed, updated_at: new Date().toISOString() })
    habit.logs.sort((a, b) => b.logged_at.localeCompare(a.logged_at))
    return log
  }
  db.habitList = () => [...db.habits].sort((a, b) => a.sort_order - b.sort_order).map((h) => ({ ...h, ...habitStats(h, h.logs) }))
  serve({
    'GET /api/habits': () => db.habitList(),
    'POST /api/habits': ({ body }) => {
      const habit = { id: id(), user_id: 'demo', ...check(body), sort_order: db.habits.length, timezone: db.profile.settings.timezone, start_date: today(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), logs: [] }
      db.habits.push(habit)
      return { id: habit.id }
    },
    'PATCH /api/habits/order': ({ body }) => {
      if (!same(body.ids, db.habits.map((h) => h.id))) refuse(409, 'Order is stale.', 'CONFLICT')
      body.ids.forEach((key, i) => (find(key).sort_order = i))
      return { ok: true }
    },
    'PUT /api/habits/:id/log': mark,
    'PATCH /api/habits/:id': ({ id: key, body }) => {
      Object.assign(find(key), check(body), { updated_at: new Date().toISOString() })
      return { id: Number(key) }
    },
    'DELETE /api/habits/:id': ({ id: key }) => {
      const habit = find(key)
      db.habits = db.habits.filter((h) => h !== habit)
      return { ok: true }
    },
  })
}
