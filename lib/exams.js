// Exam preparation: exams with a date and question/answer cards. Contract: docs/learning.md.
import { query, transaction } from './db.js'
import { ApiError } from './api-error.js'
import { date, oneOf, positiveId, text } from './validation.js'
import { daysBetween, todayInZone } from './dates.js'
import { userSettings } from './quests-server.js'
import { GRADES, schedule } from './review.js'

const MAX_EXAMS = 50
const MAX_CARDS = 500
export const MAX_NEW_CARDS = 50
// how many cards nobody has seen yet join a day's review
const NEW_PER_DAY = 20

const notFound = (what) => new ApiError(404, `${what} not found.`, 'NOT_FOUND')

/**
 * How many new cards to show today: 20, or more when the exam is close enough that 20 a day
 * would not get through them.
 */
export function newCardsToday({ fresh, introduced, daysLeft }) {
  const total = fresh + introduced
  const pace = daysLeft === null || daysLeft < 0 ? 0 : Math.ceil(total / Math.max(1, daysLeft - 1))
  return Math.min(fresh, Math.max(0, Math.max(NEW_PER_DAY, pace) - introduced))
}

function shape(row, today) {
  const days_left = row.exam_date ? daysBetween(today, row.exam_date) : null
  const fresh = newCardsToday({
    fresh: row.fresh,
    introduced: row.introduced,
    daysLeft: days_left,
  })
  return {
    id: Number(row.id),
    title: row.title,
    exam_date: row.exam_date,
    map_id: row.map_id,
    days_left,
    cards: row.cards,
    known: row.known,
    // what is left to go through today: cards whose date has come plus today's new ones
    due: row.waiting + fresh,
    new_today: fresh,
  }
}

const EXAM_SQL = `SELECT e.id,e.title,e.exam_date,e.map_id,
    COUNT(c.id)::int AS cards,
    COUNT(c.id) FILTER (WHERE c.reps >= 2 AND c.interval_days >= 3)::int AS known,
    COUNT(c.id) FILTER (WHERE c.due_on <= $2)::int AS waiting,
    COUNT(c.id) FILTER (WHERE c.id IS NOT NULL AND c.due_on IS NULL)::int AS fresh,
    COUNT(c.id) FILTER (WHERE c.first_reviewed = $2)::int AS introduced
  FROM exams e LEFT JOIN study_cards c ON c.exam_id=e.id WHERE e.user_id=$1`

const dayFor = async (userId) => todayInZone((await userSettings(userId)).timezone)

export async function listExams(userId, day) {
  const today = day || (await dayFor(userId))
  const { rows } = await query(
    `${EXAM_SQL} GROUP BY e.id ORDER BY (e.exam_date < $2) NULLS FIRST, e.exam_date NULLS LAST, e.id`,
    [userId, today],
  )
  return rows.map((row) => shape(row, today))
}

/** For Home and the morning summary: exams that are still ahead and have cards for today. */
export async function reviewsDue(userId, today) {
  return (await listExams(userId, today)).filter(
    (exam) => exam.due > 0 && (exam.days_left === null || exam.days_left >= 0),
  )
}

async function ownMap(client, userId, value) {
  if (value == null || value === '') return null
  const id = positiveId(value, 'map_id')
  const { rows } = await client.query('SELECT id FROM learning_maps WHERE id=$1 AND user_id=$2', [
    id,
    userId,
  ])
  if (!rows.length) throw notFound('Map')
  return id
}

export async function createExam(userId, body) {
  const title = text(body.title, { field: 'title', max: 160 }),
    examDate = date(body.exam_date, 'exam_date')
  const id = await transaction(async (client) => {
    await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId])
    const { rows } = await client.query('SELECT COUNT(*)::int AS n FROM exams WHERE user_id=$1', [
      userId,
    ])
    if (rows[0].n >= MAX_EXAMS) throw new ApiError(409, 'Too many exams.', 'LIMIT_REACHED')
    const mapId = await ownMap(client, userId, body.map_id)
    return (
      await client.query(
        'INSERT INTO exams(user_id,title,exam_date,map_id) VALUES($1,$2,$3,$4) RETURNING id',
        [userId, title, examDate, mapId],
      )
    ).rows[0].id
  })
  return getExam(userId, id)
}

export async function updateExam(userId, id, body) {
  id = positiveId(id)
  const values = {}
  if (body.title !== undefined) values.title = text(body.title, { field: 'title', max: 160 })
  if (body.exam_date !== undefined) values.exam_date = date(body.exam_date, 'exam_date')
  if (body.map_id !== undefined) values.map_id = await ownMap({ query }, userId, body.map_id)
  const keys = Object.keys(values)
  if (!keys.length) throw new ApiError(400, 'Nothing to update.', 'VALIDATION_ERROR')
  const { rowCount } = await query(
    `UPDATE exams SET ${keys.map((key, i) => `${key}=$${i + 3}`).join(',')},updated_at=NOW()
     WHERE id=$1 AND user_id=$2`,
    [id, userId, ...keys.map((key) => values[key])],
  )
  if (!rowCount) throw notFound('Exam')
  return getExam(userId, id)
}

export async function deleteExam(userId, id) {
  const { rowCount } = await query('DELETE FROM exams WHERE id=$1 AND user_id=$2', [
    positiveId(id),
    userId,
  ])
  if (!rowCount) throw notFound('Exam')
}

const CARD =
  'id,exam_id,doc_id,question,answer,interval_days,ease::float AS ease,reps,lapses,due_on,first_reviewed,last_reviewed'

export async function getExam(userId, id) {
  id = positiveId(id)
  const today = await dayFor(userId)
  const [exam, cards] = await Promise.all([
    query(`${EXAM_SQL} AND e.id=$3 GROUP BY e.id`, [userId, today, id]),
    query(`SELECT ${CARD} FROM study_cards WHERE exam_id=$1 AND user_id=$2 ORDER BY id`, [
      id,
      userId,
    ]),
  ])
  if (!exam.rows.length) throw notFound('Exam')
  const result = shape(exam.rows[0], today)
  // today's pile: cards whose date has come, oldest first, then the new ones
  const waiting = cards.rows
    .filter((card) => card.due_on && card.due_on <= today)
    .sort((a, b) => a.due_on.localeCompare(b.due_on) || a.id - b.id)
  const fresh = cards.rows.filter((card) => !card.due_on).slice(0, result.new_today)
  return {
    ...result,
    today,
    list: cards.rows,
    queue: [...waiting, ...fresh].map((card) => card.id),
  }
}

function cardFields(body, partial = false) {
  const values = {}
  if (!partial || body.question !== undefined)
    values.question = text(body.question, { field: 'question', max: 500 })
  if (!partial || body.answer !== undefined)
    values.answer = text(body.answer, { field: 'answer', max: 2000 })
  return values
}

/** Adds one or many cards; a question the exam already has is skipped. */
export async function addCards(userId, examId, body) {
  examId = positiveId(examId)
  if (!Array.isArray(body.cards) || !body.cards.length || body.cards.length > MAX_NEW_CARDS)
    throw new ApiError(400, 'Invalid cards.', 'VALIDATION_ERROR')
  const cards = body.cards.map((card) => cardFields(card || {}))
  const docId = body.doc_id == null ? null : positiveId(body.doc_id, 'doc_id')
  const added = await transaction(async (client) => {
    const exam = await client.query('SELECT id FROM exams WHERE id=$1 AND user_id=$2 FOR UPDATE', [
      examId,
      userId,
    ])
    if (!exam.rows.length) throw notFound('Exam')
    const existing = await client.query('SELECT question FROM study_cards WHERE exam_id=$1', [
      examId,
    ])
    const known = new Set(existing.rows.map((row) => row.question.toLowerCase()))
    const fresh = cards.filter(({ question }) => {
      const key = question.toLowerCase()
      if (known.has(key)) return false
      known.add(key)
      return true
    })
    if (existing.rows.length + fresh.length > MAX_CARDS)
      throw new ApiError(409, 'Too many cards in this exam.', 'LIMIT_REACHED')
    for (const card of fresh)
      await client.query(
        `INSERT INTO study_cards(user_id,exam_id,doc_id,question,answer)
         VALUES($1,$2,(SELECT id FROM learning_docs WHERE id=$3 AND user_id=$1),$4,$5)`,
        [userId, examId, docId, card.question, card.answer],
      )
    return fresh.length
  })
  return { added, skipped: cards.length - added }
}

export async function updateCard(userId, id, body) {
  const values = cardFields(body, true),
    keys = Object.keys(values)
  if (!keys.length) throw new ApiError(400, 'Nothing to update.', 'VALIDATION_ERROR')
  const { rows } = await query(
    `UPDATE study_cards SET ${keys.map((key, i) => `${key}=$${i + 3}`).join(',')}
     WHERE id=$1 AND user_id=$2 RETURNING ${CARD}`,
    [positiveId(id), userId, ...keys.map((key) => values[key])],
  )
  if (!rows[0]) throw notFound('Card')
  return rows[0]
}

export async function deleteCard(userId, id) {
  const { rowCount } = await query('DELETE FROM study_cards WHERE id=$1 AND user_id=$2', [
    positiveId(id),
    userId,
  ])
  if (!rowCount) throw notFound('Card')
}

/** One answer: how well the card was remembered decides when it comes back. */
export async function reviewCard(userId, id, body) {
  id = positiveId(id)
  const grade = oneOf(body.grade, GRADES, 'grade')
  const today = await dayFor(userId)
  return transaction(async (client) => {
    const { rows } = await client.query(
      `SELECT c.*, e.exam_date FROM study_cards c JOIN exams e ON e.id=c.exam_id
       WHERE c.id=$1 AND c.user_id=$2 FOR UPDATE OF c`,
      [id, userId],
    )
    if (!rows[0]) throw notFound('Card')
    const next = schedule(rows[0], grade, today, rows[0].exam_date)
    return (
      await client.query(
        `UPDATE study_cards SET interval_days=$3,ease=$4,reps=$5,lapses=$6,due_on=$7,
           first_reviewed=COALESCE(first_reviewed,$8),last_reviewed=$8
         WHERE id=$1 AND user_id=$2 RETURNING ${CARD}`,
        [id, userId, next.interval_days, next.ease, next.reps, next.lapses, next.due_on, today],
      )
    ).rows[0]
  })
}

export const DOC_PART = 9000

/** The text of a document in parts small enough for one request to the free AI tiers. */
export function splitText(content, size = DOC_PART) {
  const parts = []
  let rest = String(content || '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  while (rest.length > size) {
    // cut at a paragraph, or at least at a word
    let at = rest.lastIndexOf('\n', size)
    if (at < size / 2) at = rest.lastIndexOf(' ', size)
    if (at < size / 2) at = size
    parts.push(rest.slice(0, at).trim())
    rest = rest.slice(at).trim()
  }
  if (rest) parts.push(rest)
  return parts
}

export async function examSource(userId, examId, body) {
  const docId = positiveId(body.doc_id, 'doc_id')
  const [exam, doc] = await Promise.all([
    query('SELECT title FROM exams WHERE id=$1 AND user_id=$2', [positiveId(examId), userId]),
    query('SELECT title,content FROM learning_docs WHERE id=$1 AND user_id=$2', [docId, userId]),
  ])
  if (!exam.rows[0]) throw notFound('Exam')
  if (!doc.rows[0]) throw notFound('Document')
  const parts = splitText(doc.rows[0].content)
  if (!parts.length || parts.join('').length < 80)
    throw new ApiError(400, 'The document has too little text.', 'DOC_EMPTY')
  const part = body.part === undefined ? 0 : body.part
  if (!Number.isInteger(part) || part < 0 || part >= parts.length)
    throw new ApiError(400, 'Invalid part.', 'VALIDATION_ERROR')
  return {
    exam: exam.rows[0].title,
    doc: doc.rows[0].title,
    text: parts[part],
    part,
    parts: parts.length,
  }
}
