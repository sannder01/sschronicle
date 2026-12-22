// Finished focus sessions. The timer itself runs in the browser; a session is recorded once
// it ends, and four of 25 minutes or more in a day finish the "deep work" daily quest.
import { query } from './db.js'
import { ApiError } from './api-error.js'
import { positiveId } from './validation.js'
import { addDays, todayInZone } from './dates.js'
import { userSettings } from './quests-server.js'
import { updateTask } from './tasks.js'

export const QUEST_TEMPLATE = 'deep-work'
export const QUEST_SESSIONS = 4
export const QUEST_MINUTES = 25

async function focusToday(userId, today) {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS sessions, COALESCE(SUM(minutes),0)::int AS minutes,
            COUNT(*) FILTER (WHERE minutes >= ${QUEST_MINUTES})::int AS full_sessions
     FROM focus_sessions WHERE user_id=$1 AND day=$2`,
    [userId, today],
  )
  return rows[0]
}

export async function focusSummary(userId) {
  const today = todayInZone((await userSettings(userId)).timezone)
  const [day, week] = await Promise.all([
    focusToday(userId, today),
    query(
      `SELECT day::text AS day, SUM(minutes)::int AS minutes FROM focus_sessions
       WHERE user_id=$1 AND day > $2 GROUP BY day ORDER BY day`,
      [userId, addDays(today, -7)],
    ),
  ])
  return { today, sessions: day.sessions, minutes: day.minutes, week: week.rows }
}

export async function recordFocus(userId, body) {
  const minutes = body.minutes
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180)
    throw new ApiError(400, 'Invalid minutes.', 'VALIDATION_ERROR')
  const started = new Date(body.started_at)
  const now = Date.now()
  // the session has to fit between its start and now (a minute of slack for clocks)
  if (
    !Number.isFinite(started.getTime()) ||
    started.getTime() + minutes * 60000 > now + 60000 ||
    started.getTime() < now - 24 * 3600000
  )
    throw new ApiError(400, 'Invalid started_at.', 'VALIDATION_ERROR')
  const taskId = body.task_id == null ? null : positiveId(body.task_id, 'task_id')
  const today = todayInZone((await userSettings(userId)).timezone)
  await query(
    // two tabs may both report the same session
    `INSERT INTO focus_sessions(user_id,task_id,day,minutes,started_at)
     VALUES($1,(SELECT id FROM tasks WHERE id=$2 AND user_id=$1),$3,$4,$5)
     ON CONFLICT (user_id, started_at) DO NOTHING`,
    [userId, taskId, today, minutes, started.toISOString()],
  )
  const day = await focusToday(userId, today)
  let quest = null
  if (day.full_sessions >= QUEST_SESSIONS) {
    const { rows } = await query(
      `SELECT id FROM tasks WHERE user_id=$1 AND quest_day=$2 AND quest_template=$3 AND NOT completed`,
      [userId, today, QUEST_TEMPLATE],
    )
    if (rows[0]) quest = await updateTask(userId, rows[0].id, { completed: true })
  }
  return { today, sessions: day.sessions, minutes: day.minutes, quest }
}
