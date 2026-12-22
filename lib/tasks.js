import { query, transaction } from './db'
import { ApiError, assertOwnerFolder } from './api'
import { text, positiveId, oneOf, boolean, date, time } from './validation'
import { STATS } from './quests.js'
import { REPEATS } from './repeat.js'
import { repeatAfterChange, repeatDay } from './repeat-server.js'

const MAX_SUBTASKS = 50

function validateSubtasks(value) {
  if (!Array.isArray(value) || value.length > MAX_SUBTASKS)
    throw new ApiError(400, 'Invalid subtasks.', 'VALIDATION_ERROR')
  let last = Math.max(0, ...value.map((step) => (Number.isInteger(step?.id) ? step.id : 0)))
  const used = new Set()
  return value.map((step) => {
    if (!step || typeof step !== 'object')
      throw new ApiError(400, 'Invalid subtasks.', 'VALIDATION_ERROR')
    // new steps come without an id; a repeated one gets its own
    let id = step.id === undefined || step.id === null ? ++last : positiveId(step.id, 'subtasks')
    if (used.has(id)) id = ++last
    used.add(id)
    return {
      id,
      title: text(step.title, { field: 'subtasks', max: 200 }),
      done: step.done === undefined ? false : boolean(step.done, 'subtasks'),
    }
  })
}

export function validateTask(body, partial = false) {
  const values = {}
  if (!partial || body.title !== undefined)
    values.title = text(body.title, { field: 'title', max: 500 })
  if (!partial || body.priority !== undefined)
    values.priority = oneOf(body.priority ?? 'medium', ['low', 'medium', 'high'], 'priority')
  if (!partial || body.due_date !== undefined) values.due_date = date(body.due_date, 'due_date')
  if (!partial || body.due_time !== undefined) values.due_time = time(body.due_time, 'due_time')
  if (!partial || body.plan_date !== undefined) values.plan_date = date(body.plan_date, 'plan_date')
  // the stat a task trains on the progress page; none means Discipline
  if (!partial || body.stat !== undefined)
    values.stat = body.stat == null || body.stat === '' ? null : oneOf(body.stat, STATS, 'stat')
  if (!partial || body.folder_id !== undefined)
    values.folder_id =
      body.folder_id == null || body.folder_id === ''
        ? null
        : positiveId(body.folder_id, 'folder_id')
  if (!partial || body.repeat !== undefined)
    values.repeat =
      body.repeat == null || body.repeat === '' ? null : oneOf(body.repeat, REPEATS, 'repeat')
  if (!partial || body.subtasks !== undefined)
    values.subtasks = validateSubtasks(body.subtasks ?? [])
  if (body.completed !== undefined) {
    values.completed = boolean(body.completed, 'completed')
    values.status = values.completed ? 'done' : 'todo'
  }
  if (partial && !Object.keys(values).length) throw new ApiError(400, 'Nothing to update.')
  return values
}

export async function createTask(userId, body, source = 'web', suppliedClient) {
  const values = validateTask(body)
  const work = async (client) => {
    await assertOwnerFolder(userId, values.folder_id, 'task', client)
    if (values.due_time && !values.due_date) throw new ApiError(400, 'A time requires a due date.')
    if (values.repeat && !values.due_date)
      throw new ApiError(400, 'A repeating task requires a due date.')
    const { rows } = await client.query(
      'INSERT INTO tasks(user_id,title,due_date,due_time,priority,folder_id,source,completed,status,plan_date,stat,repeat,repeat_day,subtasks) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb) RETURNING *',
      [
        userId,
        values.title,
        values.due_date,
        values.due_time,
        values.priority,
        values.folder_id,
        source,
        values.completed ?? false,
        values.status ?? 'todo',
        values.plan_date,
        values.stat,
        values.repeat,
        repeatDay(values.repeat, values.due_date),
        JSON.stringify(values.subtasks),
      ],
    )
    return rows[0]
  }
  return suppliedClient ? work(suppliedClient) : transaction(work)
}

export async function updateTask(userId, id, body, suppliedClient) {
  id = positiveId(id)
  // one step ticked on or off, without sending the whole list
  const step = body.subtask
  const updates = step === undefined || Object.keys(body).length > 1 ? validateTask(body, true) : {}
  const work = async (client) => {
    const existing = (
      await client.query('SELECT * FROM tasks WHERE id=$1 AND user_id=$2 FOR UPDATE', [id, userId])
    ).rows[0]
    if (!existing) throw new ApiError(404, 'Task not found.', 'NOT_FOUND')
    if (updates.folder_id !== undefined)
      await assertOwnerFolder(userId, updates.folder_id, 'task', client)
    if (step !== undefined) {
      const stepId = positiveId(step?.id, 'subtask'),
        done = boolean(step?.done, 'subtask'),
        list = updates.subtasks || existing.subtasks
      if (!list.some((item) => item.id === stepId))
        throw new ApiError(404, 'Subtask not found.', 'NOT_FOUND')
      updates.subtasks = list.map((item) => (item.id === stepId ? { ...item, done } : item))
    }
    // without a date there is nothing to repeat from
    if (updates.due_date === null && updates.repeat === undefined) updates.repeat = null
    const merged = { ...existing, ...updates }
    if (!merged.due_date) updates.due_time = null
    if (merged.repeat && !merged.due_date)
      throw new ApiError(400, 'A repeating task requires a due date.')
    if (
      (updates.due_date !== undefined && updates.due_date !== existing.due_date) ||
      (updates.repeat !== undefined && updates.repeat !== existing.repeat)
    )
      updates.repeat_day = repeatDay(merged.repeat, merged.due_date)
    if (updates.subtasks) updates.subtasks = JSON.stringify(updates.subtasks)
    if (merged.due_time && !merged.due_date && body.due_time)
      throw new ApiError(400, 'A time requires a due date.')
    if (updates.completed !== undefined && updates.completed !== existing.completed)
      updates.completed_at = updates.completed ? new Date() : null
    if (
      (updates.due_date !== undefined && updates.due_date !== existing.due_date) ||
      (updates.due_time !== undefined && updates.due_time !== existing.due_time)
    ) {
      updates.notified_1h = false
      updates.notified_1d = false
      updates.pushed_1h = false
      updates.pushed_1d = false
    }
    const values = Object.values(updates)
    const assignments = Object.keys(updates).map((key, index) => key + '=$' + (index + 1))
    values.push(id, userId)
    const sql =
      'UPDATE tasks SET ' +
      assignments.join(',') +
      ',updated_at=NOW() WHERE id=$' +
      (values.length - 1) +
      ' AND user_id=$' +
      values.length +
      ' RETURNING *'
    const saved = (await client.query(sql, values)).rows[0]
    await repeatAfterChange(
      async (q, params) => (await client.query(q, params)).rows,
      existing,
      saved,
    )
    return saved
  }
  return suppliedClient ? work(suppliedClient) : transaction(work)
}

export async function deleteTask(userId, id, client = { query }) {
  const { rows } = await client.query('DELETE FROM tasks WHERE id=$1 AND user_id=$2 RETURNING id', [
    positiveId(id),
    userId,
  ])
  if (!rows.length) throw new ApiError(404, 'Task not found.', 'NOT_FOUND')
  return { ok: true }
}
