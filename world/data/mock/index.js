// A stand-in for the server of the open page: the same addresses and answers, invented records, one tab's memory.
import { todayInZone } from '@/lib/dates'
import board from './board'
import brain from './brain'
import challenges from './challenges'
import diary from './diary'
import habits from './habits'
import hub from './hub'
import lab from './lab'
import learning from './learning'
import notes from './notes'
import tasks from './tasks'
import week from './week'

class Refusal extends Error {
  constructor(status, message, code) {
    super(message)
    this.status = status
    this.code = code
    this.data = { error: message, code }
  }
}
export const refuse = (status, message = 'Not found', code = 'NOT_FOUND') => {
  throw new Refusal(status, message, code)
}

const profile = {
  user: { id: 'demo', name: 'Алекс Морен', email: 'alex@example.test', image: null, avatar_id: 'blue', google_image: null, created_at: '2025-09-01T08:00:00Z' },
  settings: { theme: 'system', language: 'ru', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', animations: true, reduce_transparency: false, daily_quests: true, accent: 'red', style: 'soft', quick_spaces: ['home', 'tasks', 'notes', 'lab'] },
  stats: { tasks: 84, completedTasks: 71, habits: 6, habitLogs: 214, challenges: 2, successfulDays: 58, learning_mastered: 17, xp: 4120 },
  telegram: { connected: false, configured: true, bot_username: 'example_bot', reminders_1h: true, reminders_1d: true },
}


// Every part of the world adds its own records and addresses: ({ db, serve, refuse, today, id }) => {}
// serve({ 'GET /api/tasks/:id': ({ id, body, query }) => answer }): the longer address goes first.
const parts = [tasks, habits, week, notes, diary, challenges, learning, board, lab, brain, hub]

export function createMock() {
  const db = { profile: structuredClone(profile) }
  let last = 1000
  const id = () => ++last
  const today = () => todayInZone(db.profile.settings.timezone)
  const routes = []
  const serve = (table) => {
    for (const [key, run] of Object.entries(table)) {
      const [method, path] = key.split(' ')
      const names = []
      const test = new RegExp(`^${path.replace(/:(\w+)/g, (_, name) => (names.push(name), '([^/]+)'))}$`)
      routes.push({ method, test, names, run })
    }
  }
  serve({
    'GET /api/profile': () => db.profile,
    'PATCH /api/profile': ({ body }) => {
      const { settings, ...own } = body
      Object.assign(db.profile.user, own)
      Object.assign(db.profile.settings, settings)
      return db.profile
    },
  })
  for (const part of parts) part({ db, serve, refuse, today, id })

  async function api(url, { method = 'GET', body } = {}) {
    const [path, query = ''] = url.split('?')
    // a real server answers a little later too
    await new Promise((done) => setTimeout(done, 40 + Math.random() * 90))
    for (const route of routes) {
      const match = route.method === method && route.test.exec(path)
      if (!match) continue
      const ids = Object.fromEntries(route.names.map((name, i) => [name, decodeURIComponent(match[i + 1])]))
      const answer = await route.run({ ...ids, body: structuredClone(body), query: new URLSearchParams(query) })
      return structuredClone(answer ?? null)
    }
    return refuse(404, `${method} ${path}`)
  }
  return { api, db, profile: structuredClone(db.profile) }
}
