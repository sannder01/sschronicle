// "Almost full control": MCP tools that call Chronicle's own REST API as the connected user,
// with the same Bearer token. lib/api.js keeps account-level routes (sign-in, keys, AI apps,
// account deletion…) out of reach and limits read-only keys to GET.
import { tokenAllowed } from '../api.js'

export const API_GUIDE = `Chronicle REST API (JSON). Call it with api_get (read) and api_call (change).
Paths start with /api. Ids are numbers. Read an object first (GET) and send the same field names back.
A 400 answer names the field that is wrong. Dates YYYY-MM-DD, times HH:MM, weekday 1 = Monday.

Tasks:        GET/POST /api/tasks · PATCH/DELETE /api/tasks/{id} (PATCH needs expected_updated_at from GET)
              repeat: daily|weekdays|weekly|biweekly|monthly (needs due_date) · subtasks: [{title, done}], tick one with PATCH {subtask: {id, done}}
              board: GET/POST /api/tasks/links · DELETE /api/tasks/links/{id} · PUT /api/tasks/canvas
Folders:      GET/POST /api/folders?entity_type=task|note · PATCH/DELETE /api/folders/{id}
Notes:        GET/POST /api/notes · GET/PATCH/PUT/DELETE /api/notes/{id} (PATCH needs version)
Habits:       GET/POST /api/habits · PATCH/DELETE /api/habits/{id} · PATCH /api/habits/order
              log a day: GET/PUT/POST /api/habits/{id}/log
Challenges:   GET/POST /api/challenges · GET/PATCH/DELETE /api/challenges/{id}
              PUT /api/challenges/{id}/entries · POST /api/challenges/{id}/restart
Schedule (day plan board): GET/POST /api/schedule · PATCH/DELETE /api/schedule/{id} · links, canvas like tasks
Timetable (weekly classes): GET/POST /api/timetable (POST {weekdays:[1..7], start_min, end_min, title, room, teacher, note, kind})
              PATCH/DELETE /api/timetable/{id} · GET /api/timetable/done?day= · PUT /api/timetable/{id}/done
              (the add_classes/list_timetable tools are simpler for this)
One-off items for one date (never repeat): GET /api/day-plans?from=YYYY-MM-DD · POST /api/day-plans {day, start_min, end_min, title, kind, room, note, color}
              PATCH/DELETE /api/day-plans/{id} (done: true|false ticks it) · minutes since midnight, multiples of 5
Diary:        GET /api/diary · GET/PUT /api/diary/{YYYY-MM-DD} (PUT {version, document}; GET first, change, send back)
Focus timer:  GET /api/focus · POST /api/focus {minutes, started_at, task_id}
Learning:     GET /api/learning/tree · GET /api/learning/summary · GET/POST /api/learning/subjects · PATCH/DELETE /api/learning/subjects/{id}
              GET/POST /api/learning/docs · GET/PATCH/DELETE /api/learning/docs/{id} (PATCH needs version)
              GET/POST /api/learning/maps · GET/PATCH/DELETE /api/learning/maps/{id} · POST /api/learning/maps/{id}/nodes|edges
              exams: GET/POST /api/learning/exams {title, exam_date} · GET/PATCH/DELETE /api/learning/exams/{id} · POST /api/learning/exams/{id}/cards {cards: [{question, answer}]}
              cards: PATCH/DELETE /api/learning/cards/{id} · POST /api/learning/cards/{id}/review {grade: again|hard|good|easy}
              PATCH/DELETE /api/learning/nodes/{id} · POST /api/learning/nodes/{id}/materials · PATCH/DELETE /api/learning/materials/{id}
Quests (progress page): GET /api/quests (today's 3 daily quests, stats, activity by day) · POST /api/quests/{task id}/reroll (once a day)
              Daily quests and own quests are tasks: a task's optional "stat" (intellect|outlook|spirit|body|discipline|creativity) is what it trains
Experiments (lab): GET/POST /api/experiments · GET/PATCH/DELETE /api/experiments/{id}; public: GET /api/lab, /api/lab/{slug}
Brain (files shared by AI agents): GET /api/brain · GET /api/brain/files/{id} · PUT /api/brain/files {path, content, base_version} · DELETE /api/brain/files/{id}?version=
              agent scheme: GET/PUT /api/brain/team {document, version}; saving it rewrites team.md
              Changing Brain, the scheme or the note CLAUDE.md needs a connection the user allowed to do that (403 SYNC_NOT_ALLOWED otherwise)
Calendar/LMS: GET/POST /api/calendar-feeds · POST/DELETE /api/calendar-feeds/{id} · POST/DELETE /api/calendar-feeds/import
Notifications: GET/PATCH /api/push (prefs) · POST /api/push/test
Profile:      GET/PATCH /api/profile (settings: theme, language, accent, timezone, daily_quests: false turns the random daily quests off…) · GET /api/profile/export · GET /api/hub

The user picks the sections each app may use. 403 SECTION_CLOSED means this one is closed for you: do not
look for a way around it, tell the user it can be opened in Profile → AI apps. The export needs every section.

Not available to AI apps: sign-in, account deletion, AI keys and connections, sessions, Telegram, AI provider keys.
Deleting is permanent: do it only when the user asked. Never repeat a write after an uncertain timeout.`

const pathSchema = {
  type: 'string',
  pattern: '^/api/[A-Za-z0-9/_\\-.]*$',
  maxLength: 200,
  description: 'API path, e.g. /api/habits or /api/notes/12',
}
const querySchema = {
  type: 'object',
  additionalProperties: { type: ['string', 'number', 'boolean'] },
  description: 'Query string parameters',
}
const ann = (readOnly, destructive = false) => ({
  readOnlyHint: readOnly,
  destructiveHint: destructive,
  idempotentHint: readOnly,
  openWorldHint: false,
})

export const apiTools = [
  {
    name: 'api_guide',
    description:
      'Map of everything Chronicle can do through its API (habits, challenges, diary, learning, experiments, schedule, timetable, settings…). Read it before api_get/api_call.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: ann(true),
  },
  {
    name: 'api_get',
    description: 'Read anything from Chronicle’s API as the user (GET). See api_guide.',
    inputSchema: {
      type: 'object',
      properties: { path: pathSchema, query: querySchema },
      required: ['path'],
      additionalProperties: false,
    },
    annotations: ann(true),
  },
  {
    name: 'api_call',
    description:
      'Change anything in Chronicle through its API as the user: POST, PUT, PATCH or DELETE with a JSON body. See api_guide. Delete only when the user asked.',
    inputSchema: {
      type: 'object',
      properties: {
        method: { type: 'string', enum: ['POST', 'PUT', 'PATCH', 'DELETE'] },
        path: pathSchema,
        query: querySchema,
        body: { type: 'object', description: 'JSON body' },
      },
      required: ['method', 'path'],
      additionalProperties: false,
    },
    annotations: ann(false, true),
  },
]
export const API_TOOL_NAMES = new Set(apiTools.map((t) => t.name))

export class ApiToolError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

/** Runs api_get/api_call by calling this site with the caller's own token. */
export async function runApiTool(name, args, { site, authorization }) {
  if (name === 'api_guide') return { guide: API_GUIDE }
  const method = name === 'api_get' ? 'GET' : args?.method
  const path = String(args?.path || '')
  if (!/^\/api\/[A-Za-z0-9/_\-.]*$/.test(path) || path.includes('..'))
    throw new ApiToolError('INVALID_ARGUMENT', 'path must look like /api/…')
  if (!tokenAllowed(path))
    throw new ApiToolError('FORBIDDEN', 'AI apps cannot use this part of Chronicle')
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method))
    throw new ApiToolError('INVALID_ARGUMENT', 'method must be POST, PUT, PATCH or DELETE')
  const url = new URL(site + path)
  for (const [k, v] of Object.entries(args?.query || {})) url.searchParams.set(k, String(v))
  const init = {
    method,
    headers: { Authorization: authorization, Accept: 'application/json' },
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
  }
  if (method !== 'GET' && args?.body !== undefined) {
    init.headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(args.body)
  }
  const res = await fetch(url, init)
  const text = await res.text()
  let data = text
  try {
    data = JSON.parse(text)
  } catch {}
  let out = { status: res.status, ok: res.ok, data }
  const size = JSON.stringify(out).length
  if (size > 60000)
    out = {
      status: res.status,
      ok: res.ok,
      truncated: true,
      note: 'The answer is large; use query parameters (limit, offset, query) or a narrower path.',
      data: JSON.stringify(data).slice(0, 55000),
    }
  return out
}
