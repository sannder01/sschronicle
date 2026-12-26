// Words and small rules every place needs. No React here.
import { addDays, displayDate, weekday } from '@/lib/dates'
import { XP_BY_PRIORITY } from '@/lib/quests'
import { REPEAT_INFO } from '@/lib/repeat'
import { isOverdueTask, isTodayTask } from '@/lib/today'

/** plural(5, ['задача', 'задачи', 'задач']) → 'задач' */
export function plural(n, [one, few, many]) {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return many
  if (b > 1 && b < 5) return few
  return b === 1 ? one : many
}
/** count(5, t, ['задача', 'задачи', 'задач'], ['task', 'tasks']) → '5 задач' */
export const count = (n, t, ru, en) => `${n} ${t(plural(n, ru), en[n === 1 ? 0 : 1])}`

/** Case, ё and accents do not matter in a search. */
export const fold = (text) => String(text ?? '').toLowerCase().replaceAll('ё', 'е')
/** 3 the beginning, 2 the beginning of a word, 1 inside, -1 no. */
export function match(text, query) {
  const at = fold(text).indexOf(query)
  if (at < 0) return -1
  return at === 0 ? 3 : /[\s\-«"(]/.test(fold(text)[at - 1]) ? 2 : 1
}

export const DAYS_SHORT = [['пн', 'Mon'], ['вт', 'Tue'], ['ср', 'Wed'], ['чт', 'Thu'], ['пт', 'Fri'], ['сб', 'Sat'], ['вс', 'Sun']]
export const DAYS_LONG = [['понедельник', 'Monday'], ['вторник', 'Tuesday'], ['среда', 'Wednesday'], ['четверг', 'Thursday'], ['пятница', 'Friday'], ['суббота', 'Saturday'], ['воскресенье', 'Sunday']]

/** "Сегодня", "Завтра", "Вчера", "пт, 25 дек." */
export function dayLabel(day, today, t, lang) {
  if (day === today) return t('Сегодня', 'Today')
  if (day === addDays(today, 1)) return t('Завтра', 'Tomorrow')
  if (day === addDays(today, -1)) return t('Вчера', 'Yesterday')
  return `${t(...DAYS_SHORT[weekday(day)])}, ${displayDate(day, lang, day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' })}`
}
export const longDate = (day, lang, options) => displayDate(day, lang, { weekday: 'long', day: 'numeric', month: 'long', ...options })

export const clock = (minutes) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
export const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
/** 70 → "1 ч 10 мин" */
export function span(minutes, t) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h && `${h} ${t('ч', 'h')}`, (m || !h) && `${m} ${t('мин', 'min')}`].filter(Boolean).join(' ')
}

export const isQuest = (task) => task.quest_slot != null
export const isLms = (task) => task.source === 'lms'
export const xpOf = (task) => XP_BY_PRIORITY[task.priority] ?? 25
export const PRIORITY = { high: ['Высокий', 'High'], medium: ['Обычный', 'Normal'], low: ['Низкий', 'Low'] }
export const repeatName = (repeat, t) => (repeat ? t(REPEAT_INFO[repeat].ru, REPEAT_INFO[repeat].en) : '')

const WEIGHT = { high: 0, medium: 1, low: 2 }
export const byDue = (a, b) =>
  (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || (a.due_time ?? '99').localeCompare(b.due_time ?? '99') || WEIGHT[a.priority] - WEIGHT[b.priority] || b.id - a.id
export const byNew = (a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id

/** What hangs on the wall at home: first the things of today, then the newest ones; quests live in the guild. */
export function nearest(tasks, today) {
  const open = tasks.filter((x) => !x.completed && !isQuest(x))
  const now = open.filter((x) => isTodayTask(x, today)).sort(byDue)
  const rest = open.filter((x) => !isTodayTask(x, today)).sort(byNew)
  return [...now, ...rest]
}
export { isOverdueTask, isTodayTask }

/** What the quick line understood: [{ kind, icon, text }] */
export function understood(parsed, { t, lang, today, folders }) {
  const date = parsed.found.includes('date')
  return [
    (date || (parsed.due_date && parsed.repeat)) && { kind: 'date', icon: 'calendar', text: dayLabel(parsed.due_date, today, t, lang) },
    parsed.due_time && { kind: 'time', icon: 'hourglass', text: date || parsed.repeat ? parsed.due_time : `${t('Сегодня', 'Today')} ${parsed.due_time}` },
    parsed.repeat && { kind: 'repeat', icon: 'recycle', text: repeatName(parsed.repeat, t) },
    parsed.folder_id && { kind: 'folder', icon: 'folder', text: folders.find((f) => Number(f.id) === parsed.folder_id)?.name ?? '' },
    parsed.priority && { kind: 'priority', icon: 'flag', text: t(...{ high: ['Срочно', 'Urgent'], medium: ['Обычный приоритет', 'Normal priority'], low: ['Не горит', 'No hurry'] }[parsed.priority]) },
  ].filter(Boolean)
}

/** The colours of the planner in the paints of this world. */
export const COLORS = {
  accent: '#d3a044', blue: '#4f8fcf', indigo: '#7a74d6', teal: '#3fa7a0', green: '#79ad4c', orange: '#e08a3a', red: '#cf4a3c', pink: '#d97ba4', graphite: '#9aa3ad',
}
export const paint = (name) => COLORS[name] ?? COLORS.accent
