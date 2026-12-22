// What finishing (or reopening) a repeating task does. `run(sql, params)` returns rows, so
// the web app and the MCP bridge share it inside their own transactions.
import { nextDue } from './repeat.js'

const day = (value) =>
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)

export async function repeatAfterChange(run, before, after) {
  if (before.completed === after.completed) return
  if (!after.completed) {
    // reopened by mistake or undone: the copy it made goes away unless it was finished too
    await run('DELETE FROM tasks WHERE repeat_prev=$1 AND user_id=$2 AND NOT completed', [
      after.id,
      after.user_id,
    ])
    return
  }
  if (!after.repeat || !after.due_date) return
  const [{ today }] = await run(
    `SELECT (NOW() AT TIME ZONE COALESCE(settings->>'timezone','UTC'))::date::text AS today
     FROM users WHERE id=$1`,
    [after.user_id],
  )
  const due = nextDue(after.repeat, day(after.due_date), today, after.repeat_day || undefined)
  const steps = (after.subtasks || []).map((step) => ({ ...step, done: false }))
  await run(
    `INSERT INTO tasks(user_id,title,due_date,due_time,priority,folder_id,source,completed,status,stat,
                       repeat,repeat_day,repeat_prev,subtasks)
     VALUES($1,$2,$3,$4,$5,$6,'web',FALSE,'todo',$7,$8,$9,$10,$11::jsonb)
     ON CONFLICT (repeat_prev) WHERE repeat_prev IS NOT NULL DO NOTHING`,
    [
      after.user_id,
      after.title,
      due,
      after.due_time,
      after.priority,
      after.folder_id,
      after.stat,
      after.repeat,
      after.repeat_day,
      after.id,
      JSON.stringify(steps),
    ],
  )
}

/** repeat_day follows the due date the user picks for a monthly task. */
export function repeatDay(repeat, dueDate) {
  return repeat === 'monthly' && dueDate ? Number(day(dueDate).slice(8, 10)) : null
}
