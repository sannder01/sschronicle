'use client'
import { XP_BY_PRIORITY } from '@/lib/quests'

// Something got done: the vivid style listens and answers with "+XP" flying out of the
// checkbox, and a short full-screen "Done" when the last thing of the day is closed.
// Other styles do not listen, so telling costs nothing there.
export const REWARD_EVENT = 'chronicle:reward'

/** The XP a finished task earns, the same rule the Progress page uses. */
export const taskXp = (task) => XP_BY_PRIORITY[task?.priority] ?? XP_BY_PRIORITY.medium

/** Is this open task one of today's (due or planned for today, or late)? */
export function isTodayTask(task, today) {
  if (!task || task.completed) return false
  const due = task.due_date ? String(task.due_date).slice(0, 10) : null,
    plan = task.plan_date ? String(task.plan_date).slice(0, 10) : null
  return Boolean((due && due <= today) || (plan && plan <= today))
}

/**
 * Celebrate from an element (usually the checkbox that was pressed).
 * kind: 'task' | 'habit'; xp: points for a task; allDone: that was the last one for today.
 */
export function celebrate(from, { kind = 'task', xp = 0, site = 'tasks', allDone = false } = {}) {
  if (typeof window === 'undefined') return
  const box = from?.getBoundingClientRect?.(),
    x = box ? box.left + box.width / 2 : window.innerWidth / 2,
    y = box ? box.top + box.height / 2 : window.innerHeight / 2
  window.dispatchEvent(new CustomEvent(REWARD_EVENT, { detail: { x, y, kind, xp, site, allDone } }))
}
