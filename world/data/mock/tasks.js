import { addDays } from '@/lib/dates'
import { dailyQuests, renderQuest, XP_BY_PRIORITY } from '@/lib/quests'
import { nextDue } from '@/lib/repeat'

const FOLDERS = [
  [1, 'Учёба', '#4a6fa5', null],
  [2, 'Курсовая', '#7a5aa6', 1],
  [3, 'Дом', '#9a6a3c', null],
  [4, 'Здоровье', '#4f8a5b', null],
  [5, 'Рассказ', '#b5483a', null],
  [6, 'Поход в горы', '#2f8a8a', null],
]
// [title, due day from today, time, folder, more]
const OPEN = [
  ['Сдать лабораторную по физике', 0, '18:00', 1, { priority: 'high', stat: 'intellect', subtasks: [['Собрать данные', 1], ['Построить график', 1], ['Написать вывод', 0]] }],
  ['Позвонить бабушке', 0, null, 3, { priority: 'medium', stat: 'spirit' }],
  ['Дочитать главу про оптику', 0, '21:30', 1, { priority: 'medium', stat: 'intellect' }],
  ['Вернуть книги в библиотеку', -2, null, 1, { priority: 'high' }],
  ['Оплатить интернет', -1, null, 3, { priority: 'medium' }],
  ['Введение к курсовой, две страницы', 1, '20:00', 2, { priority: 'high', stat: 'intellect', subtasks: [['Собрать источники', 1], ['Черновик', 0], ['Прочитать вслух', 0]] }],
  ['Купить верёвку и карабины', 1, null, 6, { priority: 'medium', stat: 'body' }],
  ['Записаться к зубному', 2, '10:30', 4, { priority: 'medium', stat: 'body' }],
  ['Полить лимонное дерево', 2, null, 3, { priority: 'low', repeat: 'weekly' }],
  ['Отправить рассказ редактору', 4, '12:00', 5, { priority: 'high', stat: 'creativity' }],
  ['Контрольная по алгебре: повторить матрицы', 5, null, 1, { priority: 'high', stat: 'intellect' }],
  ['Собрать рюкзак по списку', 6, null, 6, { priority: 'medium', subtasks: [['Спальник', 0], ['Котелок', 0], ['Аптечка', 1], ['Карта и компас', 0]] }],
  ['Забрать посылку', 3, null, 3, { priority: 'low' }],
  ['Схема опыта для второй части', 9, null, 2, { priority: 'medium', stat: 'intellect' }],
  ['Подарок сестре на день рождения', 12, null, 3, { priority: 'medium', stat: 'spirit' }],
  ['Сверить маршрут с картой перевала', 8, '19:00', 6, { priority: 'medium', stat: 'outlook' }],
  ['Третья глава: сцена у маяка', 14, null, 5, { priority: 'medium', stat: 'creativity' }],
  ['Сделать зарядку на неделю вперёд', null, null, 4, { priority: 'low', stat: 'body', plan: 0 }],
  ['Разобрать ящик с письмами', null, null, 3, { priority: 'low' }],
  ['Выучить созвездия зимнего неба', null, null, 1, { priority: 'low', stat: 'outlook' }],
  ['Придумать имя капитану', null, null, 5, { priority: 'medium', stat: 'creativity' }],
  ['Починить настольную лампу', null, null, 3, { priority: 'medium' }],
  ['Спросить про место в кружке астрономии', null, null, null, { priority: 'medium', stat: 'outlook' }],
  ['Тест: линзы и зеркала', 3, '23:59', 1, { priority: 'medium', source: 'lms', url: 'https://example.test/course/1' }],
  ['Эссе по истории мореплавания', 10, '23:59', 1, { priority: 'medium', source: 'lms', url: 'https://example.test/course/2' }],
]
const DONE = [
  ['Прибраться на столе', 0, 'low', 3], ['Сварить суп на два дня', 0, 'low', 3], ['Ответить научному руководителю', 0, 'medium', 2],
  ['Пробежка в парке', 1, 'medium', 4], ['Список источников', 1, 'high', 2], ['Купить чернила', 2, 'low', 5], ['Вторая глава: черновик', 3, 'high', 5],
  ['Сдать тест по химии', 4, 'medium', 1], ['Поменять лампочку в прихожей', 5, 'low', 3], ['План похода на бумаге', 6, 'medium', 6], ['Встреча кружка', 8, 'medium', null],
  ['Доклад про маяки', 10, 'high', 1], ['Замочить крупу', 11, 'low', 3], ['Сходить на каток', 13, 'medium', 4],
]

const LIMIT = { status: 400, code: 'VALIDATION_ERROR' }

export default function tasks({ db, serve, refuse, today, id }) {
  const start = today()
  const iso = (day, hour = 9, minute = 0) => new Date(`${addDays(start, day)}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`).toISOString()
  const blank = {
    completed: false, status: 'todo', completed_at: null, due_date: null, due_time: null, plan_date: null, priority: 'medium', stat: null, folder_id: null,
    repeat: null, repeat_day: null, repeat_prev: null, subtasks: [], source: 'web', url: null, external_id: null,
    quest_day: null, quest_slot: null, quest_template: null, quest_params: null, canvas_x: null, canvas_y: null,
    notified_1h: false, notified_1d: false, pushed_1h: false, pushed_1d: false,
  }
  db.folders = FOLDERS.map(([key, name, color, parent_id]) => ({ id: key, name, color, emoji: '📁', icon: '📁', entity_type: 'task', parent_id, canvas_x: null, canvas_y: null, created_at: iso(-90 + key) }))
  db.tasks = [
    ...OPEN.map(([title, due, due_time, folder_id, { subtasks = [], plan, ...more }], i) => ({
      ...blank, id: id(), title, due_date: due === null ? null : addDays(start, due), due_time, folder_id, ...more,
      plan_date: plan === undefined ? null : addDays(start, plan),
      repeat_day: more.repeat ? Number(addDays(start, due).slice(8)) : null,
      subtasks: subtasks.map(([name, done], n) => ({ id: n + 1, title: name, done: !!done })),
      created_at: iso(-1 - (i % 9), 10, i), updated_at: iso(-1, 10, i),
    })),
    ...DONE.map(([title, ago, priority, folder_id], i) => ({ ...blank, id: id(), title, priority, folder_id, completed: true, status: 'done', completed_at: iso(-ago, 11 + (i % 8), i), created_at: iso(-ago - 3, 9, i), updated_at: iso(-ago, 12, i) })),
  ]
  db.links = { tasks: [], folders: [] }
  db.focus = { sessions: 1, minutes: 25, seen: new Set(), week: [2, 4, 5].map((n) => ({ day: addDays(start, -n), minutes: 25 * n })) }

  const deal = () => {
    const day = today()
    db.tasks = db.tasks.filter((t) => t.quest_slot == null || t.quest_day === day || t.completed)
    if (!db.profile.settings.daily_quests || db.tasks.some((t) => t.quest_day === day) || db.dealt === day) return
    db.dealt = day
    for (const q of dailyQuests({ userId: 'demo', day }))
      db.tasks.unshift({
        ...blank, id: id(), title: renderQuest(q).title, priority: q.priority, stat: q.stat, due_date: day, source: 'quest',
        quest_day: day, quest_slot: q.slot, quest_template: q.template, quest_params: q.params, created_at: iso(0, 0, q.slot), updated_at: iso(0, 0, q.slot),
      })
  }
  db.deal = deal

  const find = (key) => db.tasks.find((t) => t.id === Number(key)) ?? refuse(404)
  const FIELDS = ['title', 'priority', 'due_date', 'due_time', 'plan_date', 'stat', 'folder_id', 'repeat']
  const clean = (body, old = {}) => {
    const next = { ...old }
    for (const f of FIELDS) if (body[f] !== undefined) next[f] = body[f] === '' ? null : body[f]
    if (body.title !== undefined) {
      next.title = String(body.title).trim()
      if (!next.title || next.title.length > 500) refuse(LIMIT.status, 'Invalid title.', LIMIT.code)
    }
    if (next.due_date === null) next.due_time = next.repeat = null
    if (next.due_time && !next.due_date) refuse(LIMIT.status, 'A time requires a due date.', LIMIT.code)
    if (next.repeat && !next.due_date) refuse(LIMIT.status, 'A repeating task requires a due date.', LIMIT.code)
    if (next.repeat && body.due_date !== undefined) next.repeat_day = Number(next.due_date.slice(8))
    if (next.folder_id != null && !db.folders.some((f) => f.id === Number(next.folder_id) && f.entity_type === 'task')) refuse(404)
    if (body.subtasks) {
      let top = Math.max(0, ...body.subtasks.map((s) => s.id ?? 0))
      next.subtasks = body.subtasks.slice(0, 50).map((s) => ({ id: s.id ?? ++top, title: s.title, done: !!s.done }))
    }
    return next
  }

  const linked = (kind, list) => ({
    [`GET /api/${kind}/links`]: () => db.links[kind],
    [`POST /api/${kind}/links`]: ({ body }) => {
      const [from_id, to_id] = [Number(body.from_id), Number(body.to_id)].sort((a, b) => a - b)
      if (from_id === to_id) refuse(400, 'Invalid link.', LIMIT.code)
      const have = db.links[kind].find((l) => l.from_id === from_id && l.to_id === to_id)
      if (have) return have
      const link = { id: id(), from_id, to_id }
      db.links[kind].push(link)
      return link
    },
    [`DELETE /api/${kind}/links/:id`]: ({ id: key }) => {
      db.links[kind] = db.links[kind].filter((l) => l.id !== Number(key))
      return { ok: true }
    },
    [`PUT /api/${kind}/canvas`]: ({ body }) => {
      for (const { id: key, x, y } of body.positions) {
        const one = list().find((t) => t.id === Number(key))
        if (one) Object.assign(one, { canvas_x: x, canvas_y: y })
      }
      return { ok: true }
    },
  })

  serve({
    ...linked('tasks', () => db.tasks),
    ...linked('folders', () => db.folders),
    'GET /api/tasks': () => {
      deal()
      return [...db.tasks].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
    },
    'POST /api/tasks': ({ body }) => {
      const now = new Date().toISOString()
      const task = { ...blank, ...clean({ title: '', ...body }), id: id(), created_at: now, updated_at: now }
      db.tasks.unshift(task)
      return task
    },
    'PATCH /api/tasks/:id': ({ id: key, body }) => {
      const task = find(key)
      if (body.subtask) {
        const step = task.subtasks.find((s) => s.id === body.subtask.id) ?? refuse(404, 'Subtask not found.')
        step.done = !!body.subtask.done
      } else {
        Object.assign(task, clean(body, task))
        if (body.completed !== undefined && body.completed !== task.completed) {
          task.completed = body.completed
          task.status = body.completed ? 'done' : 'todo'
          task.completed_at = body.completed ? new Date().toISOString() : null
          if (task.repeat && task.completed)
            db.tasks.unshift({
              ...task, id: id(), completed: false, status: 'todo', completed_at: null, plan_date: null, repeat_prev: task.id,
              due_date: nextDue(task.repeat, task.due_date, today(), task.repeat_day ?? undefined), subtasks: task.subtasks.map((s) => ({ ...s, done: false })), created_at: new Date().toISOString(),
            })
          else if (task.repeat) db.tasks = db.tasks.filter((t) => t.repeat_prev !== task.id || t.completed)
        }
      }
      task.updated_at = new Date().toISOString()
      return task
    },
    'DELETE /api/tasks/:id': ({ id: key }) => {
      const task = find(key)
      db.tasks = db.tasks.filter((t) => t !== task)
      db.links.tasks = db.links.tasks.filter((l) => l.from_id !== task.id && l.to_id !== task.id)
      return { ok: true }
    },
    'GET /api/folders': ({ query }) => {
      const kind = query.get('entity_type') ?? query.get('type') ?? 'task'
      return db.folders.filter((f) => f.entity_type === kind)
    },
    'POST /api/folders': ({ body }) => {
      const name = String(body.name ?? '').trim()
      if (!name || name.length > 100) refuse(400, 'Invalid name.', LIMIT.code)
      const entity_type = body.entity_type ?? body.entityType ?? 'task'
      const folder = {
        id: id(), name, color: body.color ?? '#007aff', emoji: body.emoji ?? '📁', icon: body.icon ?? '📁', entity_type,
        parent_id: entity_type === 'task' ? (body.parent_id ?? null) : null, canvas_x: null, canvas_y: null, created_at: new Date().toISOString(),
      }
      db.folders.push(folder)
      return folder
    },
    'PATCH /api/folders/:id': ({ id: key, body }) => {
      const folder = db.folders.find((f) => f.id === Number(key)) ?? refuse(404)
      for (let up = body.parent_id; up; up = db.folders.find((f) => f.id === up)?.parent_id) if (up === folder.id) refuse(400, 'Cycle', 'FOLDER_CYCLE')
      for (const f of ['name', 'color', 'emoji', 'parent_id']) if (body[f] !== undefined) folder[f] = body[f]
      return folder
    },
    'DELETE /api/folders/:id': ({ id: key }) => {
      const folder = db.folders.find((f) => f.id === Number(key)) ?? refuse(404)
      db.folders = db.folders.filter((f) => f !== folder)
      for (const f of db.folders) if (f.parent_id === folder.id) f.parent_id = folder.parent_id
      for (const t of db.tasks) if (t.folder_id === folder.id) t.folder_id = folder.parent_id
      for (const n of db.notes ?? []) if (n.folder_id === folder.id) Object.assign(n, { folder_id: null, version: n.version + 1 })
      return { ok: true }
    },
    'GET /api/focus': () => ({ today: today(), sessions: db.focus.sessions, minutes: db.focus.minutes, week: [...db.focus.week, { day: today(), minutes: db.focus.minutes }] }),
    'POST /api/focus': ({ body }) => {
      if (!db.focus.seen.has(body.started_at)) {
        db.focus.seen.add(body.started_at)
        db.focus.sessions++
        db.focus.minutes += body.minutes
      }
      return { today: today(), sessions: db.focus.sessions, minutes: db.focus.minutes, quest: null }
    },
  })
  db.taskXp = (t) => XP_BY_PRIORITY[t.priority] ?? 25
}
