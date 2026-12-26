import { addDays } from '@/lib/dates'
import { EMPTY_EXPERIMENT_DOCUMENT, experimentText, excerptFrom, readingMinutes, slugify } from '@/lib/experiments/format.mjs'

const p = (text) => (text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' })
const h = (text, level = 2) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] })

export default function lab({ db, serve, refuse, today, id }) {
  const start = today()
  const doc1 = {
    type: 'doc',
    content: [
      h('Гипотеза'),
      p('Если перевести утренние записи на 15 минут раньше до первого взгляда в экран, глубина фокуса в первую половину дня вырастет.'),
      h('Наблюдения'),
      p('За две недели среднее время до первого отвлечения увеличилось с 22 до 47 минут. Самый заметный эффект - в пасмурные дни.'),
    ],
  }
  const doc2 = {
    type: 'doc',
    content: [
      h('Опыт с линзой из воды'),
      p('Прозрачная сфера с водой даёт заметную хроматическую аберрацию по краям, но чёткий фокус в центре при свете свечи.'),
    ],
  }
  const doc3 = {
    type: 'doc',
    content: [
      h('Учимся запоминать стихи по маршруту'),
      p('Черновик: разложить строфы по пяти знакомым комнатам башни и проверить через неделю.'),
    ],
  }
  const make = (fields, doc) => {
    const content = experimentText(doc)
    return {
      ...fields,
      document: doc,
      content,
      reading_minutes: readingMinutes(doc),
      excerpt: excerptFrom(content),
    }
  }
  db.experiments = [
    make({ id: 1, title: 'Утро без экрана: 14 дней', summary: 'Как 15 минут тишины перед работой меняют концентрацию.', tags: ['фокус', 'привычки'], outcome: 'worked', status: 'published', slug: 'utro-bez-ekrana-demo01', version: 3, published_at: `${addDays(start, -4)}T12:00:00.000Z`, created_at: `${addDays(start, -18)}T08:00:00.000Z`, updated_at: `${addDays(start, -2)}T18:00:00.000Z` }, doc1),
    make({ id: 2, title: 'Преломление свечи в водяной сфере', summary: 'Проверка фокусного расстояния и спектра в тёмной комнате.', tags: ['оптика', 'физика'], outcome: 'mixed', status: 'draft', slug: null, version: 2, published_at: null, created_at: `${addDays(start, -7)}T14:00:00.000Z`, updated_at: `${addDays(start, -1)}T20:00:00.000Z` }, doc2),
    make({ id: 3, title: 'Дворец памяти для формул', summary: 'Связываем формулы оптики с предметами на столе.', tags: ['память', 'учёба'], outcome: null, status: 'draft', slug: null, version: 1, published_at: null, created_at: `${start}T09:00:00.000Z`, updated_at: `${start}T09:30:00.000Z` }, doc3),
  ]

  const shape = ({ content: _c, document: _d, ...rest }) => rest
  const find = (key) => db.experiments.find((e) => e.id === Number(key)) ?? refuse(404, 'Experiment not found.')

  serve({
    'GET /api/experiments': ({ query }) => {
      const status = query.get('status')
      const q = (query.get('q') ?? '').trim().toLowerCase()
      return db.experiments
        .filter((e) => (!status || e.status === status) && (!q || `${e.title} ${e.summary} ${e.tags.join(' ')}`.toLowerCase().includes(q)))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .map(shape)
    },
    'POST /api/experiments': ({ body }) => {
      const doc = body.document ?? EMPTY_EXPERIMENT_DOCUMENT
      const now = new Date().toISOString()
      const created = make(
        { id: id(), title: body.title ?? '', summary: body.summary ?? '', tags: body.tags ?? [], outcome: body.outcome ?? null, status: 'draft', slug: null, version: 1, published_at: null, created_at: now, updated_at: now },
        doc,
      )
      db.experiments.unshift(created)
      const { content: _c, ...out } = created
      return out
    },
    'GET /api/experiments/:id': ({ id: key }) => {
      const { content: _c, ...out } = find(key)
      return out
    },
    'PATCH /api/experiments/:id': ({ id: key, body }) => {
      const row = find(key)
      if (body.title !== undefined) row.title = body.title
      if (body.summary !== undefined) row.summary = body.summary
      if (body.tags !== undefined) row.tags = body.tags
      if (body.outcome !== undefined) row.outcome = body.outcome
      if (body.document !== undefined) {
        row.document = body.document
        row.content = experimentText(body.document)
        row.excerpt = excerptFrom(row.content)
        row.reading_minutes = readingMinutes(body.document)
      }
      if (body.status !== undefined) {
        row.status = body.status
        if (row.status === 'published' && !row.slug) row.slug = `${slugify(row.title || 'opyt')}-${row.id}`
        if (row.status === 'published' && !row.published_at) row.published_at = new Date().toISOString()
      }
      row.version += 1
      row.updated_at = new Date().toISOString()
      const { content: _c, ...out } = row
      return out
    },
    'DELETE /api/experiments/:id': ({ id: key }) => {
      const row = find(key)
      db.experiments = db.experiments.filter((e) => e !== row)
      return { ok: true }
    },
    'GET /api/lab': () => db.experiments.filter((e) => e.status === 'published').map(shape),
    'GET /api/lab/:slug': ({ slug }) => {
      const row = db.experiments.find((e) => e.slug === slug && e.status === 'published') ?? refuse(404)
      const { content: _c, ...out } = row
      return out
    },
  })
}
