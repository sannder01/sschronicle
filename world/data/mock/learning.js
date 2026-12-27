import { addDays } from '@/lib/dates'
import { mapStats } from '@/lib/learning-shape.mjs'
import { EMPTY_DOC, documentText, excerpt } from '@/lib/learning-docs/format.mjs'
import { schedule } from '@/lib/review'

const p = (text) => (text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' })
const h = (text, level = 2) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] })

export default function learning({ db, serve, refuse, today, id }) {
  const start = today()
  const now = new Date().toISOString()
  db.maps = [
    { id: 1, user_id: 'demo', parent_id: null, title: 'Оптика и свет', description: 'Курс физической оптики: от законов преломления до дифракции.', topic: 'Физика', color: '#4f8fcf', position: 0, archived_at: null, created_at: now, updated_at: now },
    { id: 2, user_id: 'demo', parent_id: null, title: 'Алгоритмы и графы', description: 'Поиск путей, деревья, динамическое программирование.', topic: 'Информатика', color: '#7a74d6', position: 1, archived_at: null, created_at: now, updated_at: now },
    { id: 3, user_id: 'demo', parent_id: null, title: 'История картографии', description: 'Морские карты, астролябии и звёздная навигация.', topic: 'История', color: '#c99a4a', position: 2, archived_at: null, created_at: now, updated_at: now },
  ]
  db.nodes = [
    { id: 101, map_id: 1, title: 'Закон Снеллиуса', kind: 'topic', status: 'mastered', description: 'n1 sin a1 = n2 sin a2. Полное внутреннее отражение.', x: -240, y: -120, position: 0, mastered_at: `${addDays(start, -6)}T12:00:00Z`, updated_at: now },
    { id: 102, map_id: 1, title: 'Тонкая линза', kind: 'topic', status: 'mastered', description: '1/F = 1/d + 1/f. Собирающие и рассеивающие линзы.', x: 0, y: -160, position: 1, mastered_at: `${addDays(start, -4)}T12:00:00Z`, updated_at: now },
    { id: 103, map_id: 1, title: 'Линза Френеля', kind: 'subtopic', status: 'review', description: 'Ступенчатый профиль для маяков, меньше масса и поглощение.', x: 240, y: -90, position: 2, mastered_at: null, updated_at: now },
    { id: 104, map_id: 1, title: 'Интерференция', kind: 'topic', status: 'learning', description: 'Опыт Юнга, когерентные волны, разность хода.', x: -120, y: 110, position: 3, mastered_at: null, updated_at: now },
    { id: 105, map_id: 1, title: 'Дифракционная решётка', kind: 'goal', status: 'not_started', description: 'd sin phi = k lambda.', x: 170, y: 140, position: 4, mastered_at: null, updated_at: now },
    { id: 201, map_id: 2, title: 'Обход в ширину (BFS)', kind: 'topic', status: 'mastered', description: 'Кратчайший путь в невзвешенном графе за O(V+E).', x: -210, y: -90, position: 0, mastered_at: `${addDays(start, -10)}T12:00:00Z`, updated_at: now },
    { id: 202, map_id: 2, title: 'Алгоритм Дейкстры', kind: 'topic', status: 'mastered', description: 'Очередь с приоритетом, неотрицательные веса рёбер.', x: 40, y: -120, position: 1, mastered_at: `${addDays(start, -3)}T12:00:00Z`, updated_at: now },
    { id: 203, map_id: 2, title: 'A* поиск', kind: 'subtopic', status: 'learning', description: 'Эвристика f(n) = g(n) + h(n).', x: 230, y: 40, position: 2, mastered_at: null, updated_at: now },
    { id: 204, map_id: 2, title: 'Минимальное остовное дерево', kind: 'goal', status: 'not_started', description: 'Краскал и Прим, система непересекающихся множеств.', x: -60, y: 140, position: 3, mastered_at: null, updated_at: now },
    { id: 301, map_id: 3, title: 'Портоланы Средиземноморья', kind: 'topic', status: 'mastered', description: 'Румбовые сетки и береговые ориентиры.', x: -140, y: -60, position: 0, mastered_at: `${addDays(start, -8)}T12:00:00Z`, updated_at: now },
    { id: 302, map_id: 3, title: 'Астролябия и секстант', kind: 'topic', status: 'review', description: 'Определение широты по Полярной звезде и полуденному солнцу.', x: 140, y: 70, position: 1, mastered_at: null, updated_at: now },
  ]
  db.edges = [
    { id: 1, map_id: 1, from_id: 101, to_id: 102 },
    { id: 2, map_id: 1, from_id: 102, to_id: 103 },
    { id: 3, map_id: 1, from_id: 102, to_id: 104 },
    { id: 4, map_id: 1, from_id: 104, to_id: 105 },
    { id: 5, map_id: 2, from_id: 201, to_id: 202 },
    { id: 6, map_id: 2, from_id: 202, to_id: 203 },
    { id: 7, map_id: 2, from_id: 201, to_id: 204 },
    { id: 8, map_id: 3, from_id: 301, to_id: 302 },
  ]
  db.materials = [
    { id: 1, node_id: 101, kind: 'note', title: 'Запомнить предельный угол', body: 'sin(a0) = n2 / n1, работает только при переходе из более плотной среды.', url: null },
    { id: 2, node_id: 103, kind: 'link', title: 'Как устроен маяк с линзой Френеля', body: '', url: 'https://example.org/fresnel' },
    { id: 3, node_id: 202, kind: 'note', title: 'Инвариант Дейкстры', body: 'Извлечённая из кучи вершина уже имеет окончательное минимальное расстояние.', url: null },
  ]
  const doc1 = { type: 'doc', content: [h('Оптика: конспект'), p('При переходе света из стекла в воздух луч отклоняется от нормали. Когда угол падения превышает предельный, возникает полное внутреннее отражение.')] }
  db.learningDocs = [
    { id: 1, map_id: 1, node_id: 101, title: 'Конспект по преломлению', paper: 'ruled', font: 'sans', version: 1, position: 0, document: doc1, stickers: [], content: documentText(doc1), created_at: now, updated_at: now },
    { id: 2, map_id: 2, node_id: 202, title: 'Сравнение BFS и Дейкстры', paper: 'grid', font: 'sans', version: 1, position: 0, document: { type: 'doc', content: [h('Кратчайшие пути'), p('BFS использует простую очередь, Дейкстра - двоичную кучу.')] }, stickers: [], content: 'Кратчайшие пути BFS использует простую очередь, Дейкстра - двоичную кучу.', created_at: now, updated_at: now },
  ]
  db.exams = [
    { id: 1, title: 'Экзамен по оптике', exam_date: addDays(start, 5), map_id: 1 },
    { id: 2, title: 'Коллоквиум по графам', exam_date: addDays(start, 12), map_id: 2 },
  ]
  db.cards = [
    { id: 1, exam_id: 1, doc_id: 1, question: 'Как формулируется закон Снеллиуса?', answer: 'n1 * sin(alpha1) = n2 * sin(alpha2)', interval_days: 1, ease: 2.5, reps: 1, lapses: 0, due_on: start, first_reviewed: addDays(start, -1), last_reviewed: addDays(start, -1) },
    { id: 2, exam_id: 1, doc_id: 1, question: 'Чем действительное изображение отличается от мнимого?', answer: 'Действительное образуется пересечением самих лучей и его можно получить на экране; мнимое - пересечением их продолжений.', interval_days: 0, ease: 2.5, reps: 0, lapses: 0, due_on: null, first_reviewed: null, last_reviewed: null },
    { id: 3, exam_id: 1, doc_id: null, question: 'Зачем в маяках ставят линзу Френеля?', answer: 'Она собирает свет в узкий пучок при малой толщине и массе стекла за счёт концентрических ступеней.', interval_days: 0, ease: 2.5, reps: 0, lapses: 0, due_on: null, first_reviewed: null, last_reviewed: null },
    { id: 4, exam_id: 2, doc_id: 2, question: 'Какова сложность алгоритма Дейкстры на двоичной куче?', answer: 'O((V + E) log V), при условии неотрицательных весов рёбер.', interval_days: 0, ease: 2.5, reps: 0, lapses: 0, due_on: null, first_reviewed: null, last_reviewed: null },
  ]

  const mapRow = (m) => {
    const nodes = db.nodes.filter((n) => n.map_id === m.id)
    const stats = mapStats(nodes)
    return { ...m, stats, own_stats: stats }
  }
  const shapeExam = (e) => {
    const list = db.cards.filter((c) => c.exam_id === e.id)
    const d = today()
    const waiting = list.filter((c) => c.due_on && c.due_on <= d)
    const fresh = list.filter((c) => !c.due_on)
    const known = list.filter((c) => c.reps >= 2 && c.interval_days >= 3).length
    const days_left = e.exam_date ? Math.round((new Date(`${e.exam_date}T12:00:00Z`) - new Date(`${d}T12:00:00Z`)) / 86400000) : null
    return { ...e, days_left, cards: list.length, known, due: waiting.length + fresh.length, new_today: fresh.length }
  }
  const docMeta = (d) => ({ id: d.id, map_id: d.map_id, node_id: d.node_id, title: d.title, paper: d.paper, font: d.font, version: d.version, position: d.position, created_at: d.created_at, updated_at: d.updated_at, excerpt: excerpt(d.content) })

  serve({
    'GET /api/learning/maps': () => db.maps.map(mapRow),
    'POST /api/learning/maps': ({ body }) => {
      const title = String(body.title ?? '').trim()
      if (!title) refuse(400, 'Invalid title.')
      const m = { id: id(), user_id: 'demo', parent_id: body.parent_id ?? null, title, description: body.description ?? '', topic: body.topic ?? '', color: body.color || '#5e5ce6', position: db.maps.length, archived_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }
      db.maps.push(m)
      return mapRow(m)
    },
    'GET /api/learning/maps/:id': ({ id: key }) => {
      const m = db.maps.find((x) => x.id === Number(key)) ?? refuse(404)
      const nodes = db.nodes.filter((n) => n.map_id === m.id)
      const edges = db.edges.filter((e) => e.map_id === m.id)
      const materials = db.materials.filter((mat) => nodes.some((n) => n.id === mat.node_id))
      const docs = db.learningDocs.filter((d) => d.map_id === m.id).map(docMeta)
      return { map: mapRow(m), breadcrumbs: [{ id: m.id, title: m.title }], children: [], nodes, edges, materials, docs }
    },
    'PATCH /api/learning/maps/:id': ({ id: key, body }) => {
      const m = db.maps.find((x) => x.id === Number(key)) ?? refuse(404)
      Object.assign(m, { ...(body.title !== undefined && { title: body.title }), ...(body.description !== undefined && { description: body.description }), ...(body.topic !== undefined && { topic: body.topic }), ...(body.color !== undefined && { color: body.color }), ...(body.archived !== undefined && { archived_at: body.archived ? new Date().toISOString() : null }), updated_at: new Date().toISOString() })
      return mapRow(m)
    },
    'DELETE /api/learning/maps/:id': ({ id: key }) => {
      const mid = Number(key)
      db.maps = db.maps.filter((x) => x.id !== mid)
      db.nodes = db.nodes.filter((n) => n.map_id !== mid)
      db.edges = db.edges.filter((e) => e.map_id !== mid)
      return { ok: true }
    },
    'POST /api/learning/maps/:id/nodes': ({ id: key, body }) => {
      const mid = Number(key)
      const node = { id: id(), map_id: mid, title: String(body.title ?? '').trim() || 'Новая тема', kind: body.kind || 'topic', status: body.status || 'not_started', description: body.description ?? '', x: body.x ?? (Math.random() - 0.5) * 420, y: body.y ?? (Math.random() - 0.5) * 260, position: db.nodes.length, mastered_at: body.status === 'mastered' ? new Date().toISOString() : null, updated_at: new Date().toISOString() }
      db.nodes.push(node)
      return node
    },
    'PUT /api/learning/maps/:id/positions': ({ body }) => {
      for (const pos of body.positions ?? []) {
        const n = db.nodes.find((x) => x.id === Number(pos.id))
        if (n) Object.assign(n, { x: pos.x, y: pos.y })
      }
      return { ok: true }
    },
    'POST /api/learning/maps/:id/edges': ({ id: key, body }) => {
      const edge = { id: id(), map_id: Number(key), from_id: Number(body.from_id), to_id: Number(body.to_id) }
      db.edges.push(edge)
      return edge
    },
    'DELETE /api/learning/edges/:id': ({ id: key }) => {
      db.edges = db.edges.filter((e) => e.id !== Number(key))
      return { ok: true }
    },
    'PATCH /api/learning/nodes/:id': ({ id: key, body }) => {
      const n = db.nodes.find((x) => x.id === Number(key)) ?? refuse(404)
      Object.assign(n, body, { updated_at: new Date().toISOString() })
      if (body.status === 'mastered' && !n.mastered_at) n.mastered_at = new Date().toISOString()
      if (body.status && body.status !== 'mastered') n.mastered_at = null
      return n
    },
    'DELETE /api/learning/nodes/:id': ({ id: key }) => {
      const nid = Number(key)
      db.nodes = db.nodes.filter((n) => n.id !== nid)
      db.edges = db.edges.filter((e) => e.from_id !== nid && e.to_id !== nid)
      db.materials = db.materials.filter((m) => m.node_id !== nid)
      return { ok: true }
    },
    'POST /api/learning/nodes/:id/materials': ({ id: key, body }) => {
      const mat = { id: id(), node_id: Number(key), kind: body.kind || 'note', title: String(body.title ?? '').trim(), body: body.body ?? '', url: body.url ?? null }
      db.materials.push(mat)
      return mat
    },
    'DELETE /api/learning/materials/:id': ({ id: key }) => {
      db.materials = db.materials.filter((m) => m.id !== Number(key))
      return { ok: true }
    },
    'GET /api/learning/docs': () => db.learningDocs.map(docMeta),
    'POST /api/learning/docs': ({ body }) => {
      const document = body.document ?? EMPTY_DOC
      const d = { id: id(), map_id: body.map_id ?? null, node_id: body.node_id ?? null, title: body.title ?? '', paper: body.paper ?? 'ruled', font: body.font ?? 'sans', version: 1, position: db.learningDocs.length, document, stickers: [], content: documentText(document), created_at: new Date().toISOString(), updated_at: new Date().toISOString() }
      db.learningDocs.push(d)
      return { ...docMeta(d), document: d.document, stickers: d.stickers }
    },
    'GET /api/learning/docs/:id': ({ id: key }) => {
      const d = db.learningDocs.find((x) => x.id === Number(key)) ?? refuse(404)
      return { ...docMeta(d), document: d.document, stickers: d.stickers }
    },
    'PATCH /api/learning/docs/:id': ({ id: key, body }) => {
      const d = db.learningDocs.find((x) => x.id === Number(key)) ?? refuse(404)
      if (body.title !== undefined) d.title = body.title
      if (body.paper !== undefined) d.paper = body.paper
      if (body.document !== undefined) {
        d.document = body.document
        d.content = documentText(body.document)
      }
      if (body.stickers !== undefined) d.stickers = body.stickers
      d.version += 1
      d.updated_at = new Date().toISOString()
      return { ...docMeta(d), document: d.document, stickers: d.stickers }
    },
    'DELETE /api/learning/docs/:id': ({ id: key }) => {
      db.learningDocs = db.learningDocs.filter((x) => x.id !== Number(key))
      return { ok: true }
    },
    'GET /api/learning/exams': () => db.exams.map(shapeExam),
    'POST /api/learning/exams': ({ body }) => {
      const e = { id: id(), title: String(body.title ?? '').trim() || 'Экзамен', exam_date: body.exam_date || null, map_id: body.map_id ?? null }
      db.exams.push(e)
      return { ...shapeExam(e), today: today(), list: [], queue: [] }
    },
    'GET /api/learning/exams/:id': ({ id: key }) => {
      const e = db.exams.find((x) => x.id === Number(key)) ?? refuse(404)
      const list = db.cards.filter((c) => c.exam_id === e.id)
      const d = today()
      const waiting = list.filter((c) => c.due_on && c.due_on <= d)
      const fresh = list.filter((c) => !c.due_on)
      return { ...shapeExam(e), today: d, list, queue: [...waiting, ...fresh].map((c) => c.id) }
    },
    'DELETE /api/learning/exams/:id': ({ id: key }) => {
      const eid = Number(key)
      db.exams = db.exams.filter((x) => x.id !== eid)
      db.cards = db.cards.filter((c) => c.exam_id !== eid)
      return { ok: true }
    },
    'POST /api/learning/exams/:id/cards': ({ id: key, body }) => {
      const eid = Number(key)
      let added = 0
      for (const card of body.cards ?? []) {
        if (!card.question?.trim() || !card.answer?.trim()) continue
        db.cards.push({ id: id(), exam_id: eid, doc_id: body.doc_id ?? null, question: card.question.trim(), answer: card.answer.trim(), interval_days: 0, ease: 2.5, reps: 0, lapses: 0, due_on: null, first_reviewed: null, last_reviewed: null })
        added++
      }
      return { added, skipped: (body.cards?.length ?? 0) - added }
    },
    'POST /api/learning/cards/:id/review': ({ id: key, body }) => {
      const c = db.cards.find((x) => x.id === Number(key)) ?? refuse(404)
      const exam = db.exams.find((e) => e.id === c.exam_id)
      const next = schedule(c, body.grade, today(), exam?.exam_date ?? null)
      Object.assign(c, next, { first_reviewed: c.first_reviewed ?? today(), last_reviewed: today() })
      return c
    },
    'DELETE /api/learning/cards/:id': ({ id: key }) => {
      db.cards = db.cards.filter((c) => c.id !== Number(key))
      return { ok: true }
    },
  })
}
