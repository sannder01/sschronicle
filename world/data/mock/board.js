import { addDays } from '@/lib/dates'
import { STATS, statLevel, activityStreak, REROLLS_PER_DAY } from '@/lib/quests'
import { seasonHistory } from '@/lib/seasons'

export default function board({ db, serve, refuse, today, id }) {
  const start = today()
  // give demo folders and a few tasks map positions
  const fCoords = { 1: [560, 320], 2: [1280, 290], 3: [1820, 480], 4: [820, 820], 5: [1480, 920] }
  for (const f of db.folders) {
    if (fCoords[f.id]) [f.canvas_x, f.canvas_y] = fCoords[f.id]
  }
  db.tasks.slice(0, 8).forEach((t, i) => {
    if (t.canvas_x == null) {
      t.canvas_x = 460 + (i % 4) * 410
      t.canvas_y = 460 + Math.floor(i / 4) * 380
    }
  })
  db.taskLinks = db.tasks.length >= 4 ? [
    { id: 1, from_id: db.tasks[0].id, to_id: db.tasks[1].id },
    { id: 2, from_id: db.tasks[1].id, to_id: db.tasks[2].id },
  ] : []
  db.folderLinks = [
    { id: 1, from_id: 1, to_id: 2 },
    { id: 2, from_id: 2, to_id: 3 },
  ]
  db.feeds = [
    { id: 1, name: 'Учебный календарь (демо)', url: 'https://example.test/lms.ics', last_synced_at: `${start}T07:30:00.000Z`, last_error: null, created_at: `${addDays(start, -20)}T10:00:00.000Z` },
  ]
  db.focus = [
    { day: start, minutes: 50, sessions: 2 },
    { day: addDays(start, -1), minutes: 75, sessions: 3 },
    { day: addDays(start, -2), minutes: 25, sessions: 1 },
    { day: addDays(start, -3), minutes: 100, sessions: 4 },
    { day: addDays(start, -5), minutes: 50, sessions: 2 },
  ]
  db.rerollsUsed = 0

  // deterministic year of activity for the stained glass window in Hall of Fame
  const buildActivity = () => {
    const out = []
    for (let ago = 0; ago < 365; ago++) {
      const seed = (ago * 37 + 13) % 100
      if (seed < 32 && ago > 4) continue
      const day = addDays(start, -ago)
      const xp = ago < 6 ? 45 + (ago % 3) * 35 : 15 + (seed % 7) * 20
      out.push({ day, xp, actions: Math.max(1, Math.round(xp / 22)), kinds: { tasks: Math.round(xp * 0.55), habits: Math.round(xp * 0.3), challenges: Math.round(xp * 0.15) } })
    }
    return out.sort((a, b) => a.day.localeCompare(b.day))
  }
  const activity = buildActivity()

  serve({
    'GET /api/tasks/links': () => db.taskLinks,
    'POST /api/tasks/links': ({ body }) => {
      const from_id = Number(body.from_id)
      const to_id = Number(body.to_id)
      if (!from_id || !to_id || from_id === to_id) refuse(400, 'Invalid link')
      const existing = db.taskLinks.find((l) => l.from_id === from_id && l.to_id === to_id)
      if (existing) return existing
      const link = { id: id(), from_id, to_id }
      db.taskLinks.push(link)
      return link
    },
    'DELETE /api/tasks/links/:id': ({ id: key }) => {
      db.taskLinks = db.taskLinks.filter((l) => l.id !== Number(key))
      return { ok: true }
    },
    'PATCH /api/tasks/canvas': ({ body }) => {
      for (const p of body.positions ?? []) {
        const t = db.tasks.find((x) => x.id === Number(p.id))
        if (t) Object.assign(t, { canvas_x: p.x, canvas_y: p.y })
      }
      return { ok: true }
    },
    'GET /api/folders/links': () => db.folderLinks,
    'POST /api/folders/links': ({ body }) => {
      const from_id = Number(body.from_id)
      const to_id = Number(body.to_id)
      if (!from_id || !to_id || from_id === to_id) refuse(400, 'Invalid link')
      const existing = db.folderLinks.find((l) => l.from_id === from_id && l.to_id === to_id)
      if (existing) return existing
      const link = { id: id(), from_id, to_id }
      db.folderLinks.push(link)
      return link
    },
    'DELETE /api/folders/links/:id': ({ id: key }) => {
      db.folderLinks = db.folderLinks.filter((l) => l.id !== Number(key))
      return { ok: true }
    },
    'PATCH /api/folders/canvas': ({ body }) => {
      for (const p of body.positions ?? []) {
        const f = db.folders.find((x) => x.id === Number(p.id))
        if (f) Object.assign(f, { canvas_x: p.x, canvas_y: p.y })
      }
      return { ok: true }
    },
    'GET /api/calendar-feeds': () => db.feeds,
    'POST /api/calendar-feeds': ({ body }) => {
      const feed = { id: id(), name: String(body.name || 'Календарь').trim(), url: String(body.url || '').trim(), last_synced_at: new Date().toISOString(), last_error: null, created_at: new Date().toISOString() }
      db.feeds.push(feed)
      return { feed, imported: { created: 0, updated: 0, skipped: 0 } }
    },
    'POST /api/calendar-feeds/:id': ({ id: key }) => {
      const feed = db.feeds.find((f) => f.id === Number(key)) ?? refuse(404)
      feed.last_synced_at = new Date().toISOString()
      return { feed, imported: { created: 0, updated: 1, skipped: 0 } }
    },
    'DELETE /api/calendar-feeds/:id': ({ id: key }) => {
      db.feeds = db.feeds.filter((f) => f.id !== Number(key))
      return { ok: true }
    },
    'POST /api/calendar-feeds/import': () => ({ created: 2, updated: 0, skipped: 0 }),
    'GET /api/focus': () => {
      const d = today()
      const row = db.focus.find((x) => x.day === d) ?? { sessions: 0, minutes: 0 }
      return { today: d, sessions: row.sessions, minutes: row.minutes, week: db.focus.map(({ day, minutes }) => ({ day, minutes })) }
    },
    'POST /api/focus': ({ body }) => {
      const d = today()
      let row = db.focus.find((x) => x.day === d)
      if (!row) db.focus.push((row = { day: d, sessions: 0, minutes: 0 }))
      row.sessions += 1
      row.minutes += Number(body.minutes) || 25
      db.profile.stats.xp += 20
      return { today: d, sessions: row.sessions, minutes: row.minutes, quest: null }
    },
    'GET /api/quests': () => {
      const d = today()
      db.deal()
      const daily = db.tasks.filter((t) => t.quest_day === d && t.quest_slot != null).sort((a, b) => a.quest_slot - b.quest_slot)
      const statXp = { intellect: 960, outlook: 520, spirit: 640, body: 710, discipline: 1420, creativity: 480 }
      const { streak, best } = activityStreak(activity.map((a) => a.day), d)
      return {
        today: d,
        timezone: db.profile.settings.timezone,
        daily_enabled: db.profile.settings.daily_quests !== false,
        daily,
        rerolls_left: Math.max(0, REROLLS_PER_DAY - db.rerollsUsed),
        tasks: db.tasks.filter((t) => t.quest_slot == null).slice(0, 12),
        open_tasks: db.tasks.filter((t) => !t.completed && t.quest_slot == null).length,
        stats: Object.fromEntries(STATS.map((s) => [s, statLevel(statXp[s])])),
        activity,
        season: seasonHistory(activity, d),
        history: db.tasks.filter((t) => t.completed).slice(0, 30).map((t) => ({ id: t.id, title: t.title, stat: t.stat ?? 'discipline', priority: t.priority, completed_day: (t.completed_at ?? d).slice(0, 10) })),
        streak,
        best_streak: best,
        totals: { quests: 42, tasks: db.profile.stats.completedTasks, combos: 14 },
      }
    },
    'POST /api/quests/:id/reroll': ({ id: key }) => {
      const t = db.tasks.find((x) => x.id === Number(key)) ?? refuse(404)
      if (db.rerollsUsed >= REROLLS_PER_DAY) refuse(409, 'No swaps left today.')
      db.rerollsUsed += 1
      t.title = 'Прочитать 15 страниц книги без телефона'
      t.updated_at = new Date().toISOString()
      return t
    },
  })
}
