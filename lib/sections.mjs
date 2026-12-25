// The parts of Chronicle a connected AI app may be let into. The user ticks them when an app
// connects or a key is made (Profile → AI apps); the site itself always sees everything.
import { ApiError } from './api-error.js'

/** `me` is the folder me/ of Brain: what the user wrote about themselves. */
export const SECTIONS = [
  'tasks',
  'schedule',
  'habits',
  'notes',
  'learning',
  'lab',
  'brain',
  'diary',
  'me',
]
/** Personal sections are closed until the user opens them. */
export const PERSONAL = ['diary', 'me']
export const DEFAULT_SECTIONS = SECTIONS.filter((name) => !PERSONAL.includes(name))

export const SECTION_NAMES = {
  tasks: ['Задачи', 'Tasks'],
  schedule: ['Расписание', 'Schedule'],
  habits: ['Привычки и челленджи', 'Habits and challenges'],
  notes: ['Заметки', 'Notes'],
  learning: ['Учёба', 'Learning'],
  lab: ['Лаборатория', 'Lab'],
  brain: ['«Мозг»', 'Brain'],
  diary: ['Дневник', 'Diary'],
  me: ['Личная папка me в «Мозге»', 'Personal folder me in Brain'],
}

/** Sections sent by the browser: known names only, no repeats. Nothing sent means `fallback`. */
export function sectionList(value, fallback = DEFAULT_SECTIONS) {
  if (value === undefined) return [...fallback]
  if (!Array.isArray(value) || value.some((name) => !SECTIONS.includes(name)))
    throw new ApiError(400, 'Invalid sections.', 'VALIDATION_ERROR')
  // the folder lives inside Brain
  return SECTIONS.filter(
    (name) => value.includes(name) && (name !== 'me' || value.includes('brain')),
  )
}

/**
 * What a stored connection may see. Connections made before this choice existed have no list:
 * they keep every section except the personal folder, which only the user's own computers need.
 */
export function grantSections({ sections, can_sync: canSync }) {
  if (Array.isArray(sections)) return sections.filter((name) => SECTIONS.includes(name))
  return SECTIONS.filter((name) => name !== 'me' || canSync)
}

export const closedSection = (name) =>
  new ApiError(
    403,
    `Раздел «${name}» закрыт для этого подключения. Открыть: Chronicle → Профиль → ИИ-приложения.`,
    'SECTION_CLOSED',
  )

/** Turns a list of sections into `may(name)` and `need(name)` (403 when it is closed). */
export function access(sections = SECTIONS) {
  const open = new Set(sections)
  const may = (name) => open.has(name)
  return {
    may,
    need(name) {
      if (!may(name)) throw closedSection(name)
    },
  }
}

const EVERYTHING = SECTIONS
const SELF = [] // the route itself looks at the sections, or answers nothing private
const RULES = [
  ['/api/tasks', ['tasks']],
  ['/api/focus', ['tasks']],
  ['/api/quests', ['tasks']],
  ['/api/push', ['tasks']],
  ['/api/calendar-feeds', ['tasks']],
  ['/api/folders/links', ['tasks']],
  ['/api/folders/canvas', ['tasks']],
  ['/api/folders', SELF],
  ['/api/schedule', ['schedule']],
  ['/api/timetable', ['schedule']],
  ['/api/day-plans', ['schedule']],
  ['/api/habits', ['habits']],
  ['/api/challenges', ['habits']],
  ['/api/fitness', ['habits']],
  ['/api/ai/food', ['habits']],
  ['/api/notes', ['notes']],
  ['/api/learning', ['learning']],
  ['/api/experiments', ['lab']],
  ['/api/lab', ['lab']],
  // CLAUDE.md is a note, so its signature belongs to the notes
  ['/api/brain/signatures', SELF],
  ['/api/brain', ['brain']],
  ['/api/diary', ['diary']],
  ['/api/hub', SELF],
  ['/api/profile/export', EVERYTHING],
  ['/api/profile', SELF],
]

/** Sections a REST path needs. A path nobody listed here needs all of them. */
export function sectionsForPath(path) {
  const rule = RULES.find(([prefix]) => path === prefix || path.startsWith(prefix + '/'))
  return rule ? rule[1] : EVERYTHING
}
export const hasRule = (path) =>
  RULES.some(([prefix]) => path === prefix || path.startsWith(prefix + '/'))

const TOOL_SECTIONS = {
  list_tasks: 'tasks',
  create_task: 'tasks',
  update_task: 'tasks',
  delete_task: 'tasks',
  list_notes: 'notes',
  create_note: 'notes',
  update_note: 'notes',
  sync_claude_md: 'notes',
  list_timetable: 'schedule',
  add_classes: 'schedule',
  update_class: 'schedule',
  delete_classes: 'schedule',
  brain_list: 'brain',
  brain_read: 'brain',
  brain_write: 'brain',
}
// they pick the sections by their arguments, or call the REST API, which checks again
const OPEN_TOOLS = ['get_connection', 'api_guide', 'api_get', 'api_call']

export function toolAllowed(name, may) {
  if (OPEN_TOOLS.includes(name)) return true
  if (name === 'list_folders' || name === 'create_folder') return may('tasks') || may('notes')
  return Object.hasOwn(TOOL_SECTIONS, name) && may(TOOL_SECTIONS[name])
}
