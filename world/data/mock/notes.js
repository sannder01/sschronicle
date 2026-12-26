import { addDays } from '@/lib/dates'
import { documentText, EMPTY_DOCUMENT, legacyDocument, validateDocument } from '@/lib/notes/format.mjs'

const p = (text) => (text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' })
const h = (text, level = 2) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] })
const ul = (...lines) => ({ type: 'bulletList', content: lines.map((x) => ({ type: 'listItem', content: [p(x)] })) })
const ol = (...lines) => ({ type: 'orderedList', attrs: { start: 1 }, content: lines.map((x) => ({ type: 'listItem', content: [p(x)] })) })
const todo = (...lines) => ({ type: 'taskList', content: lines.map(([x, checked]) => ({ type: 'taskItem', attrs: { checked: !!checked }, content: [p(x)] })) })
const doc = (...content) => ({ type: 'doc', content })

const FOLDERS = [[11, 'Учёба'], [12, 'Рассказ'], [13, 'Рецепты'], [14, 'Поход'], [15, 'Мысли']]
// [title, folder, days ago, pinned, document]
const NOTES = [
  ['Что взять в горы', 14, 0, true, doc(p('Общий вес рюкзака не больше четырнадцати килограммов.'), todo(['Спальник и коврик'], ['Котелок, кружка, ложка', 1], ['Аптечка', 1], ['Карта в непромокаемом чехле'], ['Фонарь и запасной огонь']), p('Воду набираем у второго моста.'))],
  ['Оптика: что спросят', 11, 0, true, doc(h('Главное'), ul('Закон преломления и предельный угол', 'Тонкая линза: где будет изображение', 'Почему у радуги такой порядок цветов'), h('Не путать', 3), p('Мнимое изображение не поймать на экран, действительное можно.'))],
  ['Смотритель маяка', 12, 1, false, doc(p('Старик зажигает огонь за час до заката, хотя кораблей нет уже девять лет.'), p('Он говорит, что огонь нужен не кораблям. Огонь нужен берегу, чтобы берег помнил, что его ждут.'), p(''), p('Имя капитана: пока пусто. Короткое, твёрдое, из двух слогов.'))],
  ['Луковый суп', 13, 2, false, doc(ol('Четыре луковицы тонко, полчаса на слабом огне', 'Ложка муки, щепотка тимьяна', 'Литр бульона, двадцать минут', 'Гренки с сыром под крышку'), p('В прошлый раз пересолил: солить только в конце.'))],
  ['План курсовой', 11, 3, false, doc(h('Введение'), p('Зачем нужны линзы маяков и почему их делали ступенями.'), h('Часть первая'), p('Как устроена линза Френеля.'), h('Часть вторая'), p('Опыт: свеча, лист стекла, тёмная комната.'))],
  ['Фразы, которые понравились', 15, 4, false, legacyDocument('Дорога становится короче, если идти её вдвоём.\nТишина тоже ответ.\nНе торопи снег.')],
  ['Созвездия зимой', 11, 6, false, doc(ul('Орион: три звезды пояса в ряд', 'Телец: красный глаз Альдебаран', 'Возничий: яркая Капелла почти над головой'), p('Смотреть после девяти, пока не взошла луна.'))],
  ['Письмо сестре (черновик)', 15, 8, false, legacyDocument('Привет!\nУ нас выпал снег, и во дворе снова горка.\nПриезжай на праздники, я испеку тот пирог.')],
  ['Чай с облепихой', 13, 9, false, legacyDocument('Горсть облепихи, имбирь, ложка мёда.\nКипяток не нужен, хватит восьмидесяти градусов.')],
  ['Маршрут через перевал', 14, 12, false, doc(p('Два дня, ночёвка у озера.'), ol('От станции до второго моста, 7 км', 'Подъём по старой тропе, 5 км', 'Озеро, лагерь', 'Перевал до полудня, потом вниз'))],
  ['Идеи на лето', 15, 20, false, legacyDocument('Научиться ходить под парусом.\nПрожить неделю без телефона.\nПосадить что-нибудь, что переживёт зиму.')],
  ['Список прочитанного', null, 26, false, doc(ul('Остров без имени', 'Краткая история стекла', 'Письма с маяка', 'Как смотреть на звёзды'))],
  ['', null, 31, false, legacyDocument('Номер мастерской, где чинят лампы, на обороте чека.')],
]
const GONE = [['Старый список покупок', 13, 5, false, legacyDocument('Хлеб, соль, спички.')]]

export default function notes({ db, serve, refuse, today, id }) {
  const start = today()
  const when = (ago, i) => `${addDays(start, -ago)}T${String(8 + (i % 11)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}:00.000Z`
  db.folders.push(...FOLDERS.map(([key, name], i) => ({ id: key, user_id: 'demo', name, emoji: '📁', icon: '📁', color: '#d59d00', entity_type: 'note', parent_id: null, canvas_x: null, canvas_y: null, created_at: when(100 - i, i) })))
  const make = ([title, folder_id, ago, pinned, document], i, gone) => ({
    id: id(), user_id: 'demo', folder_id, title, document, content: documentText(document), version: 1 + (i % 4), pinned, deleted_at: gone ? when(1, i) : null, created_at: when(ago + 9, i), updated_at: when(ago, i),
  })
  db.notes = [...NOTES.map((n, i) => make(n, i)), ...GONE.map((n, i) => make(n, i, true))]
  const list = () => [...db.notes].sort((a, b) => b.pinned - a.pinned || b.updated_at.localeCompare(a.updated_at))
  const find = (key) => db.notes.find((n) => n.id === Number(key)) ?? refuse(404)
  const read = (value) => {
    try {
      return validateDocument(value)
    } catch {
      return refuse(400, 'Invalid note document.', 'INVALID_DOCUMENT')
    }
  }
  const stale = (note, code) => {
    const error = new Error('Note was changed elsewhere.')
    Object.assign(error, { status: 409, code, data: { code, current: structuredClone(note) } })
    throw error
  }
  const change = ({ id: key, body }) => {
    const note = find(key)
    if (!Number.isInteger(body.version)) refuse(400, 'Version is required.', 'VERSION_REQUIRED')
    if (body.version !== note.version) stale(note, 'VERSION_CONFLICT')
    if (note.deleted_at && body.deleted !== false) stale(note, 'NOTE_DELETED')
    if (body.title !== undefined && body.title.length > 500) refuse(400, 'Invalid title.', 'INVALID_TITLE')
    const document = body.document === undefined ? note.document : read(body.document)
    Object.assign(note, {
      title: body.title ?? note.title, document, content: documentText(document), pinned: body.pinned ?? note.pinned,
      folder_id: body.folder_id === undefined ? note.folder_id : body.folder_id,
      deleted_at: body.deleted === undefined ? note.deleted_at : body.deleted ? new Date().toISOString() : null,
      version: note.version + 1, updated_at: new Date().toISOString(),
    })
    return note
  }
  serve({
    'GET /api/notes': ({ query }) => (query.get('fields') === 'title' ? list().map(({ id: key, title, folder_id, pinned, updated_at }) => ({ id: key, title, folder_id, pinned, updated_at })) : list()),
    'POST /api/notes': ({ body }) => {
      const document = body.document ? read(body.document) : body.content ? legacyDocument(body.content) : EMPTY_DOCUMENT
      const now = new Date().toISOString()
      const note = { id: id(), user_id: 'demo', folder_id: body.folder_id ?? body.folderId ?? null, title: body.title ?? '', document, content: documentText(document), version: 1, pinned: false, deleted_at: null, created_at: now, updated_at: now }
      db.notes.push(note)
      return note
    },
    'GET /api/notes/:id': ({ id: key }) => find(key),
    'PATCH /api/notes/:id': change,
    'PUT /api/notes/:id': change,
    'DELETE /api/notes/:id': ({ id: key, body }) => {
      const note = find(key)
      if (body?.confirm !== 'DELETE' || !note.deleted_at) refuse(400, 'Confirm the removal.', 'CONFIRM_REQUIRED')
      if (body.version !== note.version) stale(note, 'VERSION_CONFLICT')
      db.notes = db.notes.filter((n) => n !== note)
      return { success: true }
    },
  })
}
