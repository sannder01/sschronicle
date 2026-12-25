// What each space tells the scene: plain numbers made from its records. No texts, no React.
import { addDays } from '../../lib/dates.js'
import { isScheduled } from '../../lib/habits.js'

/** Habits: the share of the day's habits that were kept, oldest day first; null is a day off. */
export function habitWave(habits, days = 35) {
  if (!habits.length) return { days: [], now: 0 }
  const today = habits[0].today,
    kept = habits.map(
      (habit) => new Set(habit.logs.filter((log) => log.completed).map((log) => log.logged_at)),
    )
  const share = (day) => {
    let planned = 0,
      done = 0
    habits.forEach((habit, i) => {
      if (day < habit.start_date || !isScheduled(habit, day)) return
      planned++
      if (kept[i].has(day)) done++
    })
    return planned ? Math.round((done / planned) * 100) / 100 : null
  }
  const list = Array.from({ length: days }, (_, i) => share(addDays(today, i - days + 1)))
  return { days: list, now: list[days - 1] ?? 0 }
}

const two = (n) => String(n).padStart(2, '0')
/**
 * Schedule: when the next thing starts and how long until then. Two days and more are told in
 * days, one digit. next: { start_min }, days: whole days until its date.
 */
export function boardRows(next, days, minutes) {
  if (!next) return [{ text: `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`, hot: true }]
  const left = days * 1440 + next.start_min - minutes,
    start = `${two(Math.floor(next.start_min / 60))}:${two(next.start_min % 60)}`
  return [
    { text: start },
    {
      text: left >= 2880 ? String(days) : `${Math.floor(left / 60)}:${two(left % 60)}`,
      hot: true,
      inDays: left >= 2880,
    },
  ]
}

/** Calendar: how much waits on every day shown. Finished tasks weigh less. */
export function monthRelief(days, { month, today, tasksOn, entriesOn }) {
  return {
    days: days.map((day) => ({
      load:
        tasksOn(day).reduce((sum, task) => sum + (task.completed ? 0.3 : 1), 0) +
        entriesOn(day) * 0.45,
      out: day.slice(0, 7) !== month.slice(0, 7),
      today: day === today,
    })),
  }
}
