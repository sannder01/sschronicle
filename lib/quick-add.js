// "лаба завтра 18:00 #Универ !высокий" -> a task with a date, time, folder and priority.
// Works on what people type in Russian and English; whatever is not understood stays in the title.
import { addDays, validDate, weekday } from './dates.js'

const MONTHS = [
  ['января', 'янв', 'january', 'jan'],
  ['февраля', 'фев', 'february', 'feb'],
  ['марта', 'мар', 'march', 'mar'],
  ['апреля', 'апр', 'april', 'apr'],
  ['мая', 'май', 'may'],
  ['июня', 'июн', 'june', 'jun'],
  ['июля', 'июл', 'july', 'jul'],
  ['августа', 'авг', 'august', 'aug'],
  ['сентября', 'сен', 'сент', 'september', 'sep', 'sept'],
  ['октября', 'окт', 'october', 'oct'],
  ['ноября', 'ноя', 'november', 'nov'],
  ['декабря', 'дек', 'december', 'dec'],
]
const WEEKDAYS = [
  ['понедельник', 'пн', 'monday', 'mon'],
  ['вторник', 'вт', 'tuesday', 'tue'],
  ['среду', 'среда', 'ср', 'wednesday', 'wed'],
  ['четверг', 'чт', 'thursday', 'thu'],
  ['пятницу', 'пятница', 'пт', 'friday', 'fri'],
  ['субботу', 'суббота', 'сб', 'saturday', 'sat'],
  ['воскресенье', 'вс', 'sunday', 'sun'],
]
const PRIORITIES = {
  high: ['важно', 'срочно', 'высокий', 'high', 'urgent', '!!'],
  medium: ['обычный', 'medium'],
  low: ['низкий', 'неважно', 'low'],
}

const names = (groups) =>
  groups
    .flat()
    .sort((a, b) => b.length - a.length)
    .join('|')
const indexIn = (groups, word) => groups.findIndex((group) => group.includes(word))
const pad = (n) => String(n).padStart(2, '0')
const fold = (value) => String(value).toLowerCase().replace(/ё/g, 'е')

// \b does not know Cyrillic, so words are fenced by hand
const word = (body) => new RegExp(`(?<![\\p{L}\\p{N}#!.:/-])(?:${body})(?![\\p{L}\\p{N}])`, 'iu')

function dateFrom(day, month, year, today) {
  let y = year ? Number(year) : Number(today.slice(0, 4))
  if (year && String(year).length === 2) y += 2000
  let value = `${y}-${pad(month)}-${pad(day)}`
  if (!validDate(value)) return null
  // "5 января" typed in December means the coming one
  if (!year && value < today) {
    value = `${y + 1}-${pad(month)}-${pad(day)}`
    if (!validDate(value)) return null
  }
  return value
}

const nextWeekday = (index, today) => {
  const shift = (index - weekday(today) + 7) % 7
  return addDays(today, shift || 7)
}

// each rule: [field, pattern, read(match, today) -> value or null]
const month = names(MONTHS),
  days = names(WEEKDAYS)
const RULES = [
  ['repeat', word('каждый день|ежедневно|every day|daily'), () => ({ repeat: 'daily' })],
  [
    'repeat',
    word('по будням|каждый будний день|every weekday|on weekdays'),
    () => ({ repeat: 'weekdays' }),
  ],
  [
    'repeat',
    word(`(?:кажд(?:ый|ую|ое)|every) (${days})`),
    (m, today) => ({
      repeat: 'weekly',
      due_date: addDays(today, (indexIn(WEEKDAYS, fold(m[1])) - weekday(today) + 7) % 7),
    }),
  ],
  [
    'repeat',
    word('раз в две недели|каждые две недели|every two weeks'),
    () => ({ repeat: 'biweekly' }),
  ],
  ['repeat', word('каждую неделю|еженедельно|every week|weekly'), () => ({ repeat: 'weekly' })],
  ['repeat', word('каждый месяц|ежемесячно|every month|monthly'), () => ({ repeat: 'monthly' })],
  ['date', word('послезавтра|day after tomorrow'), (m, today) => ({ due_date: addDays(today, 2) })],
  ['date', word('(?:на )?завтра|tomorrow'), (m, today) => ({ due_date: addDays(today, 1) })],
  ['date', word('(?:на )?сегодня|today'), (m, today) => ({ due_date: today })],
  [
    'date',
    word('(?:через|in) (?:(\\d{1,3}) )?(день|дня|дней|недел[юиь]|days?|weeks?|a week|a day)'),
    (m, today) => {
      const count = m[1] ? Number(m[1]) : 1
      const total = /нед|week/i.test(m[2]) ? count * 7 : count
      return total <= 730 ? { due_date: addDays(today, total) } : null
    },
  ],
  [
    'date',
    word(`(?:до |к |by )?(\\d{1,2}) (${month})\\.?(?: (20\\d{2}))?`),
    (m, today) => {
      const value = dateFrom(m[1], indexIn(MONTHS, fold(m[2])) + 1, m[3], today)
      return value && { due_date: value }
    },
  ],
  [
    'date',
    word(`(${month})\\.? (\\d{1,2})(?:,? (20\\d{2}))?`),
    (m, today) => {
      const value = dateFrom(m[2], indexIn(MONTHS, fold(m[1])) + 1, m[3], today)
      return value && { due_date: value }
    },
  ],
  [
    'date',
    word('(?:до |к |by )?(\\d{1,2})[./](\\d{2})(?:[./](20\\d{2}|\\d{2}))?'),
    (m, today) => {
      const value = dateFrom(m[1], Number(m[2]), m[3], today)
      return value && { due_date: value }
    },
  ],
  [
    'date',
    word(`(?:(?:до|к|во?|на|by|on|next|this) )?(${days})`),
    (m, today) => ({ due_date: nextWeekday(indexIn(WEEKDAYS, fold(m[1])), today) }),
  ],
  [
    'time',
    word('(?:(?:до|к|в|на|at|by) )?([01]?\\d|2[0-3]):([0-5]\\d)'),
    (m) => ({ due_time: `${pad(m[1])}:${m[2]}` }),
  ],
  [
    'time',
    word('(?:(?:в|к|до|at|by) )?(1[0-2]|0?[1-9]) ?(утра|дня|вечера|ночи|am|pm)'),
    (m) => {
      const half = fold(m[2])
      let hour = Number(m[1]) % 12
      if (['дня', 'вечера', 'pm'].includes(half)) hour += 12
      return { due_time: `${pad(hour)}:00` }
    },
  ],
  // a bare hour ("в 18") only at the end or before a tag: "в 5 классе" is not a time
  [
    'time',
    new RegExp('(?<![\\p{L}\\p{N}])(?:в|к|at) ([01]?\\d|2[0-3])(?=\\s*(?:$|[#!]))', 'iu'),
    (m) => ({ due_time: `${pad(m[1])}:00` }),
  ],
]

/** The folder a #tag means: the exact name first, then one that starts with it. */
function findFolder(folders, tag) {
  const key = fold(tag).replace(/[_\s-]+/g, ' ')
  const named = folders.map((folder) => [folder, fold(folder.name).replace(/[_\s-]+/g, ' ')])
  return (named.find(([, name]) => name === key) ||
    named.find(([, name]) => name.startsWith(key)))?.[0]
}

/**
 * Returns { title, due_date, due_time, folder_id, priority, repeat, found }.
 * `found` lists the parts that were understood; naming a part in `skip` leaves it in the title.
 */
export function parseQuickAdd(input, { today, folders = [], skip = [] } = {}) {
  let text = ` ${String(input || '')
    .replace(/\s+/g, ' ')
    .trim()} `
  const out = {},
    found = []
  const take = (kind, match, values) => {
    text = text.slice(0, match.index) + ' ' + text.slice(match.index + match[0].length)
    Object.assign(out, values)
    found.push(kind)
  }
  if (!skip.includes('folder')) {
    const match = /(?<![\p{L}\p{N}])#([\p{L}\p{N}][\p{L}\p{N}_-]*)/iu.exec(text)
    const folder = match && findFolder(folders, match[1])
    if (folder) take('folder', match, { folder_id: Number(folder.id) })
  }
  if (!skip.includes('priority')) {
    const match = /(?<![\p{L}\p{N}!])!(!{1,2}|[\p{L}]+)(?![\p{L}\p{N}!])/iu.exec(text)
    const value = match && (match[1][0] === '!' ? '!!' : fold(match[1]))
    const priority = match && Object.keys(PRIORITIES).find((key) => PRIORITIES[key].includes(value))
    if (priority) take('priority', match, { priority })
  }
  for (const [kind, pattern, read] of RULES) {
    if (skip.includes(kind) || found.includes(kind)) continue
    // "every Monday" already gave the date
    if (kind === 'date' && out.due_date) continue
    const match = pattern.exec(text)
    const values = match && read(match, today)
    if (values) take(kind, match, values)
  }
  // a time or a repeat needs a day to hang on
  if ((out.due_time || out.repeat) && !out.due_date) out.due_date = today
  const title = text
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/^[\s,;:-]+|[\s,;:-]+$/g, '')
  // nothing left but the date: keep what was typed as the title
  if (!title) return { title: String(input || '').trim(), found: [] }
  return { title, ...out, found }
}
