// Subject states: a plain self-assessed list (name, fine / needs work / not fine, short note).
// Contract: docs/learning.md ("Subject states").
import { query } from './db.js'
import { ApiError } from './api-error.js'
import { positiveId, text, oneOf } from './validation.js'

export const SUBJECT_STATES = ['ok', 'improve', 'bad']
const MAX_SUBJECTS = 100
const COLS = 'id,title,state,note,created_at,updated_at'

const row = (r) => r && { ...r, id: Number(r.id) }

function fields(body, partial) {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new ApiError(400, 'Invalid body.', 'VALIDATION_ERROR')
  const out = {}
  if (!partial || body.title !== undefined)
    out.title = text(body.title, { field: 'title', max: 120 })
  if (body.state !== undefined) out.state = oneOf(body.state, SUBJECT_STATES, 'state')
  if (body.note !== undefined) out.note = text(body.note, { field: 'note', max: 300, min: 0 })
  return out
}

export async function listSubjects(userId) {
  const { rows } = await query(
    `SELECT ${COLS} FROM learning_subjects WHERE user_id=$1 ORDER BY created_at, id`,
    [userId],
  )
  return rows.map(row)
}

export async function createSubject(userId, body) {
  const f = fields(body, false)
  const { rows } = await query(
    `INSERT INTO learning_subjects (user_id,title,state,note)
     SELECT $1,$2,$3,$4 WHERE (SELECT COUNT(*) FROM learning_subjects WHERE user_id=$1) < $5
     RETURNING ${COLS}`,
    [userId, f.title, f.state || 'ok', f.note || '', MAX_SUBJECTS],
  )
  if (!rows[0]) throw new ApiError(409, 'Too many subjects.', 'LIMIT_REACHED')
  return row(rows[0])
}

export async function updateSubject(userId, id, body) {
  const f = fields(body, true)
  const keys = Object.keys(f)
  if (!keys.length) throw new ApiError(400, 'Nothing to update.', 'VALIDATION_ERROR')
  const sets = keys.map((k, i) => `${k}=$${i + 3}`).join(',')
  const { rows } = await query(
    `UPDATE learning_subjects SET ${sets}, updated_at=NOW() WHERE id=$1 AND user_id=$2
     RETURNING ${COLS}`,
    [positiveId(id), userId, ...keys.map((k) => f[k])],
  )
  if (!rows[0]) throw new ApiError(404, 'Subject not found.', 'NOT_FOUND')
  return row(rows[0])
}

export async function deleteSubject(userId, id) {
  const { rowCount } = await query('DELETE FROM learning_subjects WHERE id=$1 AND user_id=$2', [
    positiveId(id),
    userId,
  ])
  if (!rowCount) throw new ApiError(404, 'Subject not found.', 'NOT_FOUND')
}
