// Timetable tools for the MCP server: an AI can read the weekly timetable and fill it in, e.g.
// from screenshots of a university schedule. Uses the same rules as the web timetable.
import { ApiError } from '../api-error.js'
import {
  listTimetable,
  createTimetableEntries,
  updateTimetableEntry,
  deleteTimetableEntry,
} from '../timetable.js'
import { colors } from '../schedule.js'

const KINDS = ['study', 'work', 'sport', 'food', 'rest', 'other']
const clock = { type: 'string', pattern: '^([01]?\\d|2[0-3]):[0-5]\\d$' }
const day = { type: 'integer', minimum: 1, maximum: 7 }
const lesson = {
  title: { type: 'string', minLength: 1, maxLength: 120 },
  start: clock,
  end: clock,
  room: { type: 'string', maxLength: 60 },
  teacher: { type: 'string', maxLength: 80 },
  note: { type: 'string', maxLength: 500 },
  kind: { type: 'string', enum: KINDS },
  color: { type: 'string', enum: colors },
  checkable: { type: 'boolean', description: 'Show a done tick for this class (default true)' },
}
const ann = (readOnly, destructive = false) => ({
  readOnlyHint: readOnly,
  destructiveHint: destructive,
  idempotentHint: readOnly,
  openWorldHint: false,
})

export const timetableTools = [
  {
    name: 'list_timetable',
    description:
      'Read the weekly class timetable. weekday: 1 = Monday … 7 = Sunday; times are HH:MM in the user’s timezone.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: ann(true),
  },
  {
    name: 'add_classes',
    description:
      'Add classes to the weekly timetable in one call (e.g. from a schedule screenshot). Each item repeats every week on the given weekdays (1 = Monday). Times must be multiples of 5 minutes. Read list_timetable first to avoid duplicates.',
    inputSchema: {
      type: 'object',
      properties: {
        classes: {
          type: 'array',
          minItems: 1,
          maxItems: 80,
          items: {
            type: 'object',
            properties: {
              weekdays: { type: 'array', items: day, minItems: 1, maxItems: 7 },
              ...lesson,
            },
            required: ['weekdays', 'title', 'start', 'end'],
            additionalProperties: false,
          },
        },
      },
      required: ['classes'],
      additionalProperties: false,
    },
    annotations: ann(false),
  },
  {
    name: 'update_class',
    description: 'Change one timetable entry by id (from list_timetable).',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'integer', minimum: 1 }, weekday: day, ...lesson },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: ann(false),
  },
  {
    name: 'delete_classes',
    description:
      'Delete timetable entries by id. Only when the user asks, e.g. to replace an old timetable.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'integer', minimum: 1 }, minItems: 1, maxItems: 150 },
      },
      required: ['ids'],
      additionalProperties: false,
    },
    annotations: ann(false, true),
  },
]
export const TIMETABLE_TOOL_NAMES = new Set(timetableTools.map((t) => t.name))

const toMin = (value, field) => {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(value ?? ''))
  if (!m) throw new ApiError(400, `${field} must be HH:MM`, 'INVALID_ARGUMENT')
  return Number(m[1]) * 60 + Number(m[2])
}
const toClock = (min) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const show = (e) => ({
  id: e.id,
  weekday: e.weekday,
  start: toClock(e.start_min),
  end: toClock(e.end_min),
  title: e.title,
  room: e.room,
  teacher: e.teacher,
  note: e.note,
  kind: e.kind,
  checkable: e.checkable,
})
function fields(item) {
  const out = {}
  for (const k of ['title', 'room', 'teacher', 'note', 'kind', 'color', 'checkable'])
    if (item[k] !== undefined) out[k] = item[k]
  if (item.start !== undefined) out.start_min = toMin(item.start, 'start')
  if (item.end !== undefined) out.end_min = toMin(item.end, 'end')
  return out
}

export async function runTimetableTool(userId, name, args = {}) {
  if (!args || typeof args !== 'object' || Array.isArray(args))
    throw new ApiError(400, 'Arguments must be an object', 'INVALID_ARGUMENT')
  if (name === 'list_timetable') return { classes: (await listTimetable(userId)).map(show) }
  if (name === 'add_classes') {
    const list = args.classes
    if (!Array.isArray(list) || !list.length || list.length > 80)
      throw new ApiError(400, 'classes must be a list of 1–80 items', 'INVALID_ARGUMENT')
    const added = []
    for (const [i, item] of list.entries()) {
      try {
        const rows = await createTimetableEntries(userId, {
          kind: 'study',
          ...fields(item),
          weekdays: item.weekdays,
        })
        added.push(...rows.map(show))
      } catch (error) {
        if (error instanceof ApiError)
          throw new ApiError(
            400,
            `Item ${i + 1} (${item?.title}): ${error.message} Added before it: ${added.length}.`,
            error.code,
          )
        throw error
      }
    }
    return { added: added.length, classes: added }
  }
  if (name === 'update_class') {
    const { id, weekday, ...rest } = args
    const body = fields(rest)
    if (weekday !== undefined) body.weekday = weekday
    return show(await updateTimetableEntry(userId, id, body))
  }
  if (name === 'delete_classes') {
    if (!Array.isArray(args.ids) || !args.ids.length || args.ids.length > 150)
      throw new ApiError(400, 'ids must be a list', 'INVALID_ARGUMENT')
    let deleted = 0
    for (const id of args.ids) {
      try {
        await deleteTimetableEntry(userId, id)
        deleted++
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'NOT_FOUND') throw error
      }
    }
    return { deleted }
  }
  throw new ApiError(400, 'Unknown tool', 'INVALID_ARGUMENT')
}
