// Repeating tasks: when one is finished the next one appears. Pure date maths lives here.
import { addDays, weekday } from './dates.js'

export const REPEATS = ['daily', 'weekdays', 'weekly', 'biweekly', 'monthly']
export const REPEAT_INFO = {
  daily: { ru: 'Каждый день', en: 'Every day' },
  weekdays: { ru: 'По будням', en: 'On weekdays' },
  weekly: { ru: 'Каждую неделю', en: 'Every week' },
  biweekly: { ru: 'Раз в две недели', en: 'Every two weeks' },
  monthly: { ru: 'Каждый месяц', en: 'Every month' },
}

const pad = (n) => String(n).padStart(2, '0')

/** The same day of the next month; the 31st becomes the last day of a shorter month. */
function nextMonth(day, wanted) {
  let year = Number(day.slice(0, 4)),
    month = Number(day.slice(5, 7)) + 1
  if (month > 12) {
    month = 1
    year++
  }
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${pad(month)}-${pad(Math.min(wanted, last))}`
}

function step(repeat, day, monthDay) {
  if (repeat === 'daily') return addDays(day, 1)
  if (repeat === 'weekly') return addDays(day, 7)
  if (repeat === 'biweekly') return addDays(day, 14)
  if (repeat === 'monthly') return nextMonth(day, monthDay)
  let next = addDays(day, 1)
  while (weekday(next) > 4) next = addDays(next, 1)
  return next
}

/**
 * The next due date after finishing a task due on `due`. Always later than today, so a task
 * that was late for a week comes back once, not seven times.
 */
export function nextDue(repeat, due, today, monthDay = Number(due.slice(8, 10))) {
  if (!REPEATS.includes(repeat)) return null
  let next = step(repeat, due, monthDay)
  while (next <= today) next = step(repeat, next, monthDay)
  return next
}
