// One meaning of "for today" for every counter in Chronicle: an open task that is due today,
// planned for today or an earlier day, or late.
const dayOf = (value) => (value ? String(value).slice(0, 10) : null)

export function isTodayTask(task, today) {
  if (!task || task.completed) return false
  const due = dayOf(task.due_date),
    plan = dayOf(task.plan_date)
  return Boolean((due && due <= today) || (plan && plan <= today))
}

export function isOverdueTask(task, today) {
  const due = dayOf(task?.due_date)
  return Boolean(task && !task.completed && due && due < today)
}

/** The same rule for SQL. `day` is a parameter such as $2. */
export const todayTaskSql = (day) => `(NOT completed AND (due_date<=${day} OR plan_date<=${day}))`
