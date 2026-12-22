// The day in one list for Home: timetable, tasks and habits together. Pure, used by lib/hub.js.
import { isOverdueTask } from './today.js'

const toMinutes = (value) => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(value || '')
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

/**
 * timed: what has a place on the clock, in order. anytime: everything else for today,
 * late tasks first, then tasks, then habits; finished ones go to the end of their kind.
 */
export function buildAgenda({ today, entries = [], tasks = [], habits = [] }) {
  const timed = entries.map((entry) => ({
    kind: 'class',
    id: Number(entry.id),
    title: entry.title,
    type: entry.kind,
    room: entry.room || '',
    start: Number(entry.start_min),
    end: Number(entry.end_min),
    checkable: entry.checkable !== false,
    done: Boolean(entry.done),
  }))
  const loose = []
  for (const task of tasks) {
    const due = task.due_date ? String(task.due_date).slice(0, 10) : null
    const start = due === today ? toMinutes(task.due_time) : null
    const item = {
      kind: 'task',
      id: Number(task.id),
      title: task.title,
      priority: task.priority,
      quest: Boolean(task.quest),
      overdue: isOverdueTask(task, today),
      due_date: due,
      checkable: true,
      done: Boolean(task.completed),
    }
    if (start === null) loose.push(item)
    else timed.push({ ...item, start, end: null })
  }
  timed.sort((a, b) => a.start - b.start || (a.end ?? 0) - (b.end ?? 0) || a.id - b.id)
  const weight = { high: 0, medium: 1, low: 2 }
  loose.sort(
    (a, b) =>
      Number(a.done) - Number(b.done) ||
      Number(b.overdue) - Number(a.overdue) ||
      Number(a.quest) - Number(b.quest) ||
      (weight[a.priority] ?? 1) - (weight[b.priority] ?? 1) ||
      a.id - b.id,
  )
  const marks = habits.map((habit) => ({
    kind: 'habit',
    id: Number(habit.id),
    title: habit.name,
    color: habit.color || null,
    checkable: true,
    done: Boolean(habit.done),
  }))
  marks.sort((a, b) => Number(a.done) - Number(b.done))
  return { timed, anytime: [...loose, ...marks] }
}
