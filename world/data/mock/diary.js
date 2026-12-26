import { addDays } from '@/lib/dates'
import { emptyDiary, validateDiary } from '@/lib/diary/format.mjs'

const p = (...parts) => ({ type: 'paragraph', ...(parts.length && { content: parts.map((x) => (typeof x === 'string' ? { type: 'text', text: x } : x)) }) })
const em = (text) => ({ type: 'text', text, marks: [{ type: 'italic' }] })
const b = (text) => ({ type: 'text', text, marks: [{ type: 'bold' }] })
const h = (text) => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] })
const ul = (...lines) => ({ type: 'bulletList', content: lines.map((x) => ({ type: 'listItem', content: [p(x)] })) })
const todo = (...lines) => ({ type: 'taskList', content: lines.map(([x, checked]) => ({ type: 'taskItem', attrs: { checked: !!checked }, content: [p(x)] })) })

/** A ridge, a moon and three gulls, as a hand would draw them. */
const drawing = () => {
  const line = (n, at) => Array.from({ length: n + 1 }, (_, i) => at(i / n).map((v) => Math.round(v * 1e5) / 1e5))
  const wave = (t, k) => Math.sin(t * k) * 0.5 + Math.sin(t * k * 2.3 + 1) * 0.3
  const ink = (id, color, width, points) => ({ id, color, width, points })
  return [
    ink('ridge-1', 'ink', 4, line(60, (t) => [0.06 + t * 0.88, 0.6 - Math.abs(Math.sin(t * 5.2)) * 0.34 - wave(t, 21) * 0.03])),
    ink('ridge-2', 'blue', 4, line(60, (t) => [0.04 + t * 0.92, 0.8 - Math.abs(Math.sin(t * 3.6 + 0.8)) * 0.22 - wave(t, 17) * 0.02])),
    ink('moon', 'rose', 4, line(40, (t) => [0.76 + Math.cos(t * 6.4) * 0.045, 0.2 + Math.sin(t * 6.4) * 0.08])),
    ...[[0.3, 0.2], [0.37, 0.14], [0.24, 0.13]].map(([x, y], i) => ink(`gull-${i}`, 'ink', 2, line(12, (t) => [x + (t - 0.5) * 0.05, y - Math.abs(Math.sin(t * 6.28)) * 0.03]))),
    ink('water', 'sage', 2, line(50, (t) => [0.08 + t * 0.84, 0.91 + wave(t, 40) * 0.012])),
  ]
}

// [days ago, mood, own words, paper, more]
const PAGES = [
  [1, 'calm', 'снег и тишина', 'ruled', {
    rich: [
      p('С утра шёл снег, такой крупный, что казалось, его кто-то вырезает ножницами. Я опоздал на первую пару и совсем не расстроился.'),
      p('В библиотеке досталось место у окна. Дочитал про маяки: оказывается, линзу собирали из ', b('сотен'), ' стеклянных призм, и каждую шлифовали руками.'),
      p('Вечером растопил камин и просто сидел. ', em('Надо чаще просто сидеть.')),
    ],
  }],
  [2, 'inspired', '', 'ruled', {
    rich: [
      p('Придумал, чем закончится рассказ! Старик не гасит огонь. Он ', b('учит'), ' соседскую девочку его зажигать.'),
      h('Что осталось'),
      ul('Сцена в шторм', 'Письмо, которое не дошло', 'Имя капитана'),
      p('Писал до полуночи, чай остыл дважды.'),
    ],
    stickers: [{ id: 's-idea', kind: 'note', x: 0.6, y: 330, rot: 2, w: 200, color: 'yellow', text: 'Первая фраза: «Девять лет ни одного корабля».' }, { id: 's-star', kind: 'stamp', x: 0.86, y: 40, rot: -6, emoji: '⭐', size: 52 }],
  }],
  [3, 'tired', 'длинный день', 'plain', { rich: [p('Лаборатория, потом смена в лавке, потом ещё лаборатория. Ноги гудят.'), p('Хорошее: покупатель оставил на прилавке мандарин и записку «это вам».')] }],
  [5, 'happy', 'горы видно!', 'ruled', {
    rich: [p('Воздух стал прозрачный, и с причала увидели перевал. Летом мы будем вон там, за вторым зубцом.'), p('Нарисовал, чтобы не забыть.')],
    strokes: drawing(),
    photo: ['home_day-s', 'Вид из башни.jpg'],
  }],
  [6, 'calm', '', 'ruled', { rich: [p('Полил лимон. На нём новый лист, размером с ноготь.')] }],
  [8, 'happy', 'кружок', 'grid', {
    rich: [p('Первый раз сам навёл трубу на Сатурн. Кольца видно! Маленький, как нарисованный.'), todo(['Выучить зимние созвездия'], ['Спросить про дежурство в башне', 1], ['Купить красный фонарь'])],
  }],
  [10, null, '', 'ruled', { rich: [p('Доклад прошёл хорошо, хотя голос дрожал первую минуту. Потом увлёкся и забыл бояться.')] }],
  [13, 'happy', 'каток', 'ruled', { rich: [p('Упал семь раз. Смеялся восемь.')] }],
  [17, 'tired', '', 'plain', { rich: [p('Ничего особенного. И это тоже запись.')] }],
  [23, 'inspired', 'первый снег', 'ruled', { rich: [p('Первый снег. Весь город вышел на улицу, будто его позвали.')] }],
  [30, 'calm', '', 'ruled', { rich: [p('Завёл этот дневник. Обещаю себе писать хотя бы строчку в день.')] }],
]

/** A small photo for the page, made of one of the paintings of this world. */
async function snapshot(name) {
  const image = new Image()
  image.src = `/world/art/${name}.avif`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 560
  canvas.height = 420
  const g = canvas.getContext('2d')
  const scale = canvas.height / image.naturalHeight
  g.drawImage(image, (canvas.width - image.naturalWidth * scale) / 2, 0, image.naturalWidth * scale, canvas.height)
  return { src: canvas.toDataURL('image/jpeg', 0.82), width: canvas.width, height: canvas.height }
}

export default function diary({ db, serve, refuse, today, id }) {
  const start = today()
  db.diary = {}
  const photos = new Map()
  for (const [ago, mood, mood_note, paper, { rich, photo, ...more }] of PAGES) {
    const day = addDays(start, -ago)
    const at = `${day}T20:15:00.000Z`
    db.diary[day] = { id: String(id()), user_id: 'demo', entry_date: day, version: 2, created_at: at, updated_at: at, document: validateDiary({ ...emptyDiary(), mood, mood_note, paper, rich: { type: 'doc', content: rich }, ...more }) }
    if (photo) photos.set(day, photo)
  }
  serve({
    'GET /api/diary': () =>
      Object.values(db.diary)
        .sort((a, b) => b.entry_date.localeCompare(a.entry_date))
        .map((e) => ({ entry_date: e.entry_date, updated_at: e.updated_at, version: e.version, preview: e.document.text.replace(/\s+/g, ' ').slice(0, 120), mood: e.document.mood, mood_note: e.document.mood_note })),
    'GET /api/diary/:day': async ({ day }) => {
      const page = db.diary[day]
      if (page && photos.has(day)) {
        const [name, title] = photos.get(day)
        photos.delete(day)
        page.document.photos = [{ id: 'photo-1', name: title, ...(await snapshot(name)) }]
      }
      return page ?? { entry_date: day, version: 0, document: emptyDiary() }
    },
    'PUT /api/diary/:day': ({ day, body }) => {
      const old = db.diary[day]
      if ((old?.version ?? 0) !== body.version) {
        const error = new Error('Page was changed elsewhere.')
        throw Object.assign(error, { status: 409, code: 'VERSION_CONFLICT', data: { code: 'VERSION_CONFLICT', current: structuredClone(old) } })
      }
      let document
      try {
        document = validateDiary(body.document)
      } catch {
        refuse(400, 'Invalid diary document.', 'INVALID_DOCUMENT')
      }
      const now = new Date().toISOString()
      return (db.diary[day] = { id: old?.id ?? String(id()), user_id: 'demo', entry_date: day, version: body.version + 1, created_at: old?.created_at ?? now, updated_at: now, document })
    },
  })
}
