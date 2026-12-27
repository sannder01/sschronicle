import { addDays } from '@/lib/dates'
import { challengeStats, canMarkChallengeDate } from '@/lib/challenges'

const CHALLENGES = [
  {
    title: '30 дней без сахара',
    description: 'Только фрукты, мёд и тёмный шоколад. Без газировок и сладостей.',
    icon: 'flame',
    color: '#d96b38',
    duration: 30,
    startedAgo: 17,
    missed: [6, 11],
    notes: { 0: 'Даже не тянуло к витрине пекарни.', 3: 'Вечером спас чай с облепихой.', 10: 'Первая неделя была самой сложной.' },
  },
  {
    title: 'Утренние страницы',
    description: 'Три страницы от руки сразу после пробуждения.',
    icon: 'book',
    color: '#4f7fb5',
    duration: 21,
    startedAgo: 8,
    missed: [],
    notes: { 0: 'Написал про маяк и зимний берег.', 4: 'Перо скользило легко.' },
  },
  {
    title: 'Бег 14 дней подряд',
    description: 'Минимум 3 км в любую погоду.',
    icon: 'run',
    color: '#4e8a5c',
    duration: 14,
    startedAgo: 28,
    missed: [19],
    notes: { 14: 'Финальный забег под снегом!' },
  },
]

export default function challenges({ db, serve, refuse, today, id }) {
  const start = today()
  const tz = db.profile.settings.timezone
  db.challenges = CHALLENGES.map((c, idx) => {
    const cid = idx + 1
    const aid = id()
    const startDate = addDays(start, -c.startedAgo)
    const entries = []
    const daysDone = Math.min(c.startedAgo, c.duration - 1)
    for (let i = 0; i <= daysDone; i++) {
      const ago = daysDone - i
      const date = addDays(startDate, i)
      if (date > start) break
      if (i === daysDone && idx === 1) continue // leave today open on 2nd challenge
      const failed = c.missed.includes(ago)
      entries.push({
        id: id(),
        attempt_id: aid,
        user_id: 'demo',
        entry_date: date,
        status: failed ? 'failed' : 'success',
        note: c.notes[ago] ?? '',
        updated_at: `${date}T19:00:00.000Z`,
      })
    }
    const attempt = { id: aid, challenge_id: cid, user_id: 'demo', start_date: startDate, duration: c.duration, timezone: tz, created_at: `${startDate}T08:00:00.000Z` }
    return {
      id: cid,
      user_id: 'demo',
      title: c.title,
      description: c.description,
      icon: c.icon,
      color: c.color,
      archived_at: null,
      created_at: `${startDate}T08:00:00.000Z`,
      updated_at: `${start}T08:00:00.000Z`,
      attempts: [attempt],
      entries: { [aid]: entries },
      current: attempt,
    }
  })

  const find = (key) => db.challenges.find((c) => c.id === Number(key)) ?? refuse(404, 'Challenge not found')
  const detail = (c, attemptId) => {
    const attempt = attemptId ? c.attempts.find((a) => a.id === Number(attemptId)) : c.attempts[0]
    if (!attempt) refuse(404, 'Attempt not found')
    const entries = [...(c.entries[attempt.id] ?? [])].sort((a, b) => b.entry_date.localeCompare(a.entry_date))
    const { attempts, entries: _e, current: _cur, ...base } = c
    return { challenge: base, attempts, attempt, entries, stats: challengeStats(attempt, entries) }
  }

  serve({
    'GET /api/challenges': () =>
      db.challenges.map((c) => {
        const attempt = c.attempts[0]
        const entries = c.entries[attempt.id] ?? []
        const { attempts: _a, entries: _e, current: _cur, ...base } = c
        return { ...base, attempt, stats: challengeStats(attempt, entries) }
      }),
    'POST /api/challenges': ({ body }) => {
      const title = String(body.title ?? '').trim()
      if (!title || title.length > 160) refuse(400, 'Invalid title.', 'VALIDATION_ERROR')
      const duration = Math.min(366, Math.max(1, Number(body.duration) || 30))
      const startDate = body.start_date || today()
      const cid = id()
      const aid = id()
      const now = new Date().toISOString()
      const attempt = { id: aid, challenge_id: cid, user_id: 'demo', start_date: startDate, duration, timezone: db.profile.settings.timezone, created_at: now }
      const created = {
        id: cid,
        user_id: 'demo',
        title,
        description: String(body.description ?? '').trim(),
        icon: body.icon || 'flame',
        color: body.color || '#d96b38',
        archived_at: null,
        created_at: now,
        updated_at: now,
        attempts: [attempt],
        entries: { [aid]: [] },
        current: attempt,
      }
      db.challenges.unshift(created)
      const { attempts: _a, entries: _e, current: _cur, ...base } = created
      return base
    },
    'GET /api/challenges/:id': ({ id: key, query }) => detail(find(key), query.get('attempt')),
    'PATCH /api/challenges/:id': ({ id: key, body }) => {
      const c = find(key)
      if (Object.hasOwn(body, 'archived')) {
        c.archived_at = body.archived ? new Date().toISOString() : null
      } else {
        const title = String(body.title ?? '').trim()
        if (!title) refuse(400, 'Invalid title.', 'VALIDATION_ERROR')
        c.title = title
        c.description = String(body.description ?? '').trim()
        c.icon = body.icon || c.icon
        c.color = body.color || c.color
        if (body.duration !== undefined || body.start_date !== undefined) {
          const attempt = c.attempts[0]
          if (attempt.start_date > today()) {
            if (body.start_date) attempt.start_date = body.start_date
            if (body.duration) attempt.duration = Math.min(366, Math.max(1, Number(body.duration)))
          }
        }
      }
      c.updated_at = new Date().toISOString()
      return detail(c)
    },
    'DELETE /api/challenges/:id': ({ id: key }) => {
      const c = find(key)
      db.challenges = db.challenges.filter((x) => x !== c)
      return { ok: true }
    },
    'POST /api/challenges/:id/restart': ({ id: key, body }) => {
      const c = find(key)
      if (body?.previous_attempt_id != null && Number(body.previous_attempt_id) !== c.attempts[0].id) {
        refuse(409, 'The challenge already has a newer attempt.')
      }
      const aid = id()
      const attempt = {
        id: aid,
        challenge_id: c.id,
        user_id: 'demo',
        start_date: body?.start_date || today(),
        duration: Math.min(366, Math.max(1, Number(body?.duration) || c.attempts[0].duration)),
        timezone: db.profile.settings.timezone,
        created_at: new Date().toISOString(),
      }
      c.attempts.unshift(attempt)
      c.entries[aid] = []
      c.current = attempt
      c.archived_at = null
      return detail(c)
    },
    'PUT /api/challenges/:id/entries': ({ id: key, body }) => {
      const c = find(key)
      if (c.archived_at) refuse(409, 'Restore this challenge first.')
      const attempt = c.attempts.find((a) => a.id === Number(body.attempt_id)) ?? c.attempts[0]
      if (!canMarkChallengeDate(attempt, body.date)) refuse(400, 'Invalid date for attempt.')
      const list = (c.entries[attempt.id] ??= [])
      let entry = list.find((e) => e.entry_date === body.date)
      if (!entry) {
        entry = { id: id(), attempt_id: attempt.id, user_id: 'demo', entry_date: body.date, status: 'unset', note: '' }
        list.push(entry)
      }
      entry.status = body.status
      entry.note = String(body.note ?? '')
      entry.updated_at = new Date().toISOString()
      return entry
    },
  })
}
