import { addDays, weekday } from '@/lib/dates'

const at = (text) => {
  const [h, m] = text.split(':').map(Number)
  return h * 60 + m
}
// [weekdays 1..7, from, to, title, kind, room, colour, can be marked]
const WEEK = [
  [[1, 2, 3, 4, 5, 6, 7], '08:00', '08:30', 'Завтрак', 'food', '', 'orange', true],
  [[1, 3], '09:00', '10:20', 'Физика: оптика', 'study', 'Корпус А, 214', 'blue', false],
  [[1, 4], '10:40', '12:00', 'Алгебра', 'study', 'Корпус А, 118', 'indigo', false],
  [[2, 5], '09:30', '10:50', 'История мореплавания', 'study', 'Старая библиотека', 'teal', false],
  [[2, 4], '11:10', '12:30', 'Лабораторная', 'study', 'Лаборатория 3', 'blue', false],
  [[3], '12:20', '13:40', 'Семинар по курсовой', 'study', 'Кабинет 7', 'indigo', false],
  [[1, 2, 3, 4, 5], '13:50', '14:30', 'Обед', 'food', '', 'orange', true],
  [[1, 3, 5], '17:30', '18:45', 'Скалодром', 'sport', 'Зал у моста', 'green', true],
  [[2, 4], '16:00', '18:30', 'Смена в книжной лавке', 'work', 'Лавка на площади', 'graphite', true],
  [[6], '11:00', '13:00', 'Кружок астрономии', 'study', 'Башня', 'indigo', true],
  [[6], '15:30', '17:00', 'Прогулка к морю', 'rest', 'Старый причал', 'teal', true],
  [[7], '12:00', '14:30', 'Обед с семьёй', 'food', '', 'pink', true],
  [[6, 7], '18:30', '20:30', 'Писать рассказ', 'other', '', 'red', true],
  [[1, 2, 3, 4, 5, 6, 7], '22:30', '23:00', 'Чтение перед сном', 'rest', '', 'graphite', true],
]

export default function week({ db, serve, refuse, today, id }) {
  const start = today()
  const stamp = new Date().toISOString()
  const make = (weekday, e) => ({ id: id(), weekday, teacher: '', note: '', room: '', color: 'accent', checkable: true, kind: 'other', ...e, created_at: stamp, updated_at: stamp })
  db.week = WEEK.flatMap(([days, from, to, title, kind, room, color, checkable]) => days.map((d) => make(d, { start_min: at(from), end_min: at(to), title, kind, room, color, checkable })))
  db.weekDone = [{ day: start, entry_id: db.week.find((e) => e.weekday === weekday(start) + 1 && e.title === 'Завтрак')?.id }]
  db.plans = [
    [0, '14:00', '14:40', 'Забрать очки из мастерской', 'other', 'Улица Стекольщиков, 4', 'teal'],
    [2, '10:30', '11:15', 'Зубной', 'other', 'Клиника у парка', 'red'],
    [5, '19:00', '22:00', 'Новогодний ужин', 'rest', 'Дома', 'pink'],
    [8, '19:00', '20:00', 'Сбор перед походом', 'other', 'Кафе «Якорь»', 'green'],
    [-1, '16:00', '17:00', 'Примерка куртки', 'other', '', 'graphite'],
  ].map(([n, from, to, title, kind, room, color]) => ({ id: id(), day: addDays(start, n), start_min: at(from), end_min: at(to), title, kind, room, note: '', color, done: n < 0 }))

  const order = (a, b) => (a.day ?? a.weekday).toString().localeCompare((b.day ?? b.weekday).toString()) || a.start_min - b.start_min || a.id - b.id
  const check = (body) => {
    const e = { ...body }
    if (e.title !== undefined && !(e.title = String(e.title).trim())) refuse(400, 'Invalid title.', 'VALIDATION_ERROR')
    return e
  }
  const ends = (e) => (e.end_min > e.start_min ? e : refuse(400, 'Invalid time.', 'VALIDATION_ERROR'))
  const entry = (key) => db.week.find((e) => e.id === Number(key)) ?? refuse(404)
  const plan = (key) => db.plans.find((e) => e.id === Number(key)) ?? refuse(404)
  serve({
    'GET /api/timetable/done': ({ query }) => ({ day: query.get('day'), entry_ids: db.weekDone.filter((d) => d.day === query.get('day')).map((d) => d.entry_id) }),
    'PUT /api/timetable/:id/done': ({ id: key, body }) => {
      const e = entry(key)
      if (weekday(body.day) + 1 !== e.weekday || (body.done && !e.checkable)) refuse(400, 'Invalid day.', 'VALIDATION_ERROR')
      db.weekDone = db.weekDone.filter((d) => d.day !== body.day || d.entry_id !== e.id)
      if (body.done) db.weekDone.push({ day: body.day, entry_id: e.id })
      return { day: body.day, entry_id: e.id, done: body.done }
    },
    'GET /api/timetable': () => [...db.week].sort(order),
    'POST /api/timetable': ({ body: { weekdays, ...body } }) => {
      const made = [...weekdays].sort().map((d) => ends(make(d, check(body))))
      db.week.push(...made)
      return made
    },
    'PATCH /api/timetable/:id': ({ id: key, body }) => Object.assign(entry(key), check(body), { updated_at: new Date().toISOString() }),
    'DELETE /api/timetable/:id': ({ id: key }) => {
      const e = entry(key)
      db.week = db.week.filter((x) => x !== e)
      return { ok: true }
    },
    'GET /api/day-plans': ({ query }) => {
      const from = query.get('from')
      return { items: db.plans.filter((p) => p.day >= from).sort(order), earlier: db.plans.filter((p) => p.day < from).map((p) => p.day).sort().at(-1) ?? null }
    },
    'POST /api/day-plans': ({ body }) => {
      const { teacher, checkable, ...rest } = check(body)
      const p = ends({ id: id(), room: '', note: '', color: 'accent', kind: 'other', done: false, ...rest })
      db.plans.push(p)
      return p
    },
    'PATCH /api/day-plans/:id': ({ id: key, body }) => Object.assign(plan(key), check(body)),
    'DELETE /api/day-plans/:id': ({ id: key }) => {
      const p = plan(key)
      db.plans = db.plans.filter((x) => x !== p)
      return { ok: true }
    },
  })
}
