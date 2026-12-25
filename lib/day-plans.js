// One-off schedule items (the film strip): each belongs to one date and never repeats.
import { query, transaction } from './db.js'
import { ApiError } from './api-error.js'
import { boolean, date, positiveId } from './validation.js'
import { validateTimetableEntry } from './timetable.js'

const FIELDS = 'id,day::text AS day,start_min,end_min,title,kind,room,note,color,done'
const DAY_LIMIT = 30

function requiredDay(value, field = 'day') {
  const day = date(value, field)
  if (!day) throw new ApiError(400, 'Invalid ' + field + '.', 'VALIDATION_ERROR')
  return day
}

export function validateDayPlan(body, partial = false) {
  // the same fields and limits as a weekly item, with a date in place of the weekday
  const values = validateTimetableEntry({ ...body, weekday: 1, weekdays: undefined }, partial)
  for (const key of ['weekday', 'teacher', 'checkable']) delete values[key]
  if (!partial || body.day !== undefined) values.day = requiredDay(body.day)
  if (body.done !== undefined) values.done = boolean(body.done, 'done')
  if (!Object.keys(values).length) throw new ApiError(400, 'Nothing to update.', 'VALIDATION_ERROR')
  return values
}

/** Items from a date on, in order; `earlier` is the newest date before it, if there is any. */
export async function listDayPlans(userId, fromValue) {
  const from = requiredDay(fromValue, 'from')
  const [items, older] = await Promise.all([
    query(
      `SELECT ${FIELDS} FROM day_plans WHERE user_id=$1 AND day>=$2 ORDER BY day,start_min,id`,
      [userId, from],
    ),
    query('SELECT MAX(day)::text AS earlier FROM day_plans WHERE user_id=$1 AND day<$2', [
      userId,
      from,
    ]),
  ])
  return { items: items.rows, earlier: older.rows[0].earlier }
}

async function checkRoom(client, userId, day, exceptId = 0) {
  const { rows } = await client.query(
    'SELECT COUNT(*)::int AS count FROM day_plans WHERE user_id=$1 AND day=$2 AND id<>$3',
    [userId, day, exceptId],
  )
  if (rows[0].count >= DAY_LIMIT)
    throw new ApiError(400, `A day can have at most ${DAY_LIMIT} items.`, 'LIMIT_REACHED')
}

export async function createDayPlan(userId, body) {
  const values = validateDayPlan(body)
  return transaction(async (client) => {
    await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId])
    await checkRoom(client, userId, values.day)
    const keys = Object.keys(values)
    const { rows } = await client.query(
      `INSERT INTO day_plans(user_id,${keys.join(',')})
       VALUES($1,${keys.map((_, i) => '$' + (i + 2)).join(',')}) RETURNING ${FIELDS}`,
      [userId, ...keys.map((key) => values[key])],
    )
    return rows[0]
  })
}

export async function updateDayPlan(userId, idValue, body) {
  const id = positiveId(idValue)
  const updates = validateDayPlan(body, true)
  return transaction(async (client) => {
    await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId])
    const existing = (
      await client.query(`SELECT ${FIELDS} FROM day_plans WHERE id=$1 AND user_id=$2`, [id, userId])
    ).rows[0]
    if (!existing) throw new ApiError(404, 'Item not found.', 'NOT_FOUND')
    const merged = { ...existing, ...updates }
    if (merged.end_min <= merged.start_min)
      throw new ApiError(400, 'End time must be after start time.', 'VALIDATION_ERROR')
    if (merged.day !== existing.day) await checkRoom(client, userId, merged.day, id)
    const keys = Object.keys(updates)
    const { rows } = await client.query(
      `UPDATE day_plans SET ${keys.map((key, i) => `${key}=$${i + 3}`).join(',')},updated_at=NOW()
       WHERE id=$1 AND user_id=$2 RETURNING ${FIELDS}`,
      [id, userId, ...keys.map((key) => updates[key])],
    )
    return rows[0]
  })
}

export async function deleteDayPlan(userId, id) {
  const { rows } = await query('DELETE FROM day_plans WHERE id=$1 AND user_id=$2 RETURNING id', [
    positiveId(id),
    userId,
  ])
  if (!rows.length) throw new ApiError(404, 'Item not found.', 'NOT_FOUND')
  return { ok: true }
}
