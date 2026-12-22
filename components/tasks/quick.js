// What quick add understood, in words: chips under the field and the hint in quick search.
import { addDays, displayDate, weekday } from '@/lib/dates'
import { REPEAT_INFO } from '@/lib/repeat'

const SHORT_DAYS = [
  ['пн', 'Mon'],
  ['вт', 'Tue'],
  ['ср', 'Wed'],
  ['чт', 'Thu'],
  ['пт', 'Fri'],
  ['сб', 'Sat'],
  ['вс', 'Sun'],
]

/** "Сегодня", "Завтра", "25 дек., пт" */
export function dayLabel(day, today, t, language) {
  if (day === today) return t('Сегодня', 'Today')
  if (day === addDays(today, 1)) return t('Завтра', 'Tomorrow')
  return `${displayDate(day, language)}, ${t(...SHORT_DAYS[weekday(day)])}`
}

export function describeQuickAdd(parsed, { t, language, today, folders }) {
  const out = []
  if (parsed.found.includes('date') || (parsed.due_date && parsed.repeat))
    out.push({
      kind: 'date',
      icon: 'calendar',
      text: dayLabel(parsed.due_date, today, t, language),
    })
  if (parsed.due_time)
    out.push({
      kind: 'time',
      icon: 'clock',
      // a time alone means today: say so
      text:
        parsed.found.includes('date') || parsed.repeat
          ? parsed.due_time
          : `${t('Сегодня', 'Today')} ${parsed.due_time}`,
    })
  if (parsed.repeat)
    out.push({
      kind: 'repeat',
      icon: 'repeat',
      text: t(REPEAT_INFO[parsed.repeat].ru, REPEAT_INFO[parsed.repeat].en),
    })
  if (parsed.folder_id)
    out.push({
      kind: 'folder',
      icon: 'folder',
      text: folders.find((folder) => Number(folder.id) === parsed.folder_id)?.name || '',
    })
  if (parsed.priority)
    out.push({
      kind: 'priority',
      icon: 'up',
      text: {
        high: t('Высокий приоритет', 'High priority'),
        medium: t('Обычный приоритет', 'Medium priority'),
        low: t('Низкий приоритет', 'Low priority'),
      }[parsed.priority],
    })
  return out
}
