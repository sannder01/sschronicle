// Morning digest and deadline reminders sent as web push, run by /api/cron/notify.
import { query } from './db.js'
import { todayInZone, weekday, validTimezone } from './dates.js'
import { pushToUser } from './push.js'

const hhmm = (min) =>
  String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0')
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const list = (items, n = 120) => cut(items.join(', '), n)

/** Local "HH:MM" in a time zone. */
export function timeInZone(timezone, now = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now)
}

/** Builds the digest text for one user and day: timetable, plans for today, deadlines today. */
export async function buildDigest(userId, { timezone = 'UTC', language = 'ru', day } = {}) {
  const en = language === 'en'
  const today = day || todayInZone(timezone)
  const [classes, plans, due] = await Promise.all([
    query(
      'SELECT title,start_min,room FROM timetable_entries WHERE user_id=$1 AND weekday=$2 ORDER BY start_min,id',
      [userId, weekday(today) + 1],
    ),
    query(
      `SELECT id,title FROM tasks WHERE user_id=$1 AND NOT completed AND plan_date<=$2
       ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, id`,
      [userId, today],
    ),
    query(
      `SELECT id,title,due_time FROM tasks WHERE user_id=$1 AND NOT completed AND due_date=$2
       ORDER BY due_time NULLS LAST, id`,
      [userId, today],
    ),
  ])
  const planned = new Set(plans.rows.map((r) => r.id))
  const deadlines = due.rows.filter((r) => !planned.has(r.id))
  const lines = []
  if (classes.rows.length)
    lines.push(
      '📚 ' +
        list(
          classes.rows.map(
            (c) => hhmm(c.start_min) + ' ' + c.title + (c.room ? ' (' + c.room + ')' : ''),
          ),
        ),
    )
  if (plans.rows.length)
    lines.push((en ? '✅ Plans: ' : '✅ Планы: ') + list(plans.rows.map((p) => p.title)))
  if (deadlines.length)
    lines.push(
      (en ? '⏰ Due today: ' : '⏰ Срок сегодня: ') +
        list(deadlines.map((d) => d.title + (d.due_time ? ' ' + d.due_time : ''))),
    )
  const date = new Intl.DateTimeFormat(en ? 'en-US' : 'ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(today + 'T12:00:00Z'))
  return {
    title: (en ? 'Good morning · ' : 'Доброе утро · ') + date,
    body: lines.length
      ? lines.join('\n')
      : en
        ? 'No classes, plans or deadlines today. Free day!'
        : 'Сегодня ни пар, ни планов, ни сроков. Свободный день!',
    counts: { classes: classes.rows.length, plans: plans.rows.length, deadlines: deadlines.length },
  }
}

function minutes(hm) {
  const [h, m] = hm.split(':').map(Number)
  return h * 60 + m
}

/**
 * Sends today's digest to users whose local time has reached their digest time (within a
 * 4-hour window, so a late cron run still delivers but nobody gets it at night). Each user
 * is claimed in the database first, so two overlapping runs cannot both send it.
 */
export async function sendDigests({ now = new Date(), deadline = Infinity } = {}) {
  const { rows } = await query(
    `SELECT u.id, COALESCE(np.digest_time,'07:30') AS digest_time, np.last_digest_on,
            COALESCE(u.settings->>'timezone','UTC') AS timezone, u.settings->>'language' AS language
     FROM users u LEFT JOIN notify_prefs np ON np.user_id=u.id
     WHERE COALESCE(np.digest_enabled,TRUE)
       AND EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id=u.id)`,
  )
  let sent = 0
  for (const u of rows) {
    if (Date.now() > deadline) break
    const timezone = validTimezone(u.timezone) ? u.timezone : 'UTC'
    const day = todayInZone(timezone, now)
    const since = minutes(timeInZone(timezone, now)) - minutes(u.digest_time)
    if (since < 0 || since >= 240) continue
    if (u.last_digest_on && String(u.last_digest_on).slice(0, 10) === day) continue
    const claim = await query(
      `INSERT INTO notify_prefs(user_id,last_digest_on) VALUES($1,$2)
       ON CONFLICT(user_id) DO UPDATE SET last_digest_on=EXCLUDED.last_digest_on
       WHERE notify_prefs.last_digest_on IS DISTINCT FROM EXCLUDED.last_digest_on
       RETURNING user_id`,
      [u.id, day],
    )
    if (!claim.rows.length) continue
    const digest = await buildDigest(u.id, { timezone, language: u.language, day })
    if (await pushToUser(u.id, { ...digest, url: '/app', tag: 'digest-' + day })) sent++
  }
  return sent
}

/** "Due within 24 hours" and "due within one hour" reminders, once per task each. */
export async function sendDeadlineReminders({ deadline = Infinity } = {}) {
  const totals = { pushed_1d: 0, pushed_1h: 0 }
  for (const kind of ['1h', '1d']) {
    const flag = 'pushed_' + kind,
      pref = 'deadline_' + kind
    const { rows } = await query(
      `SELECT t.id,t.user_id,t.title,t.due_date,t.due_time,u.settings->>'language' AS language
       FROM tasks t JOIN users u ON u.id=t.user_id
       LEFT JOIN notify_prefs np ON np.user_id=t.user_id
       CROSS JOIN LATERAL (SELECT (t.due_date + CASE WHEN t.due_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         THEN t.due_time::time ELSE TIME '23:59' END)
         AT TIME ZONE COALESCE(u.settings->>'timezone','UTC') AS at) d
       WHERE NOT t.completed AND t.due_date IS NOT NULL AND NOT t.${flag}
         AND COALESCE(np.${pref},TRUE)
         AND EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id=t.user_id)
         AND d.at > ${kind === '1h' ? 'NOW()' : "NOW()+INTERVAL '1 hour'"}
         AND d.at <= NOW()+INTERVAL '${kind === '1h' ? '1 hour' : '24 hours'}'
       ORDER BY d.at LIMIT 100`,
    )
    for (const task of rows) {
      if (Date.now() > deadline) return totals
      const claim = await query(`UPDATE tasks SET ${flag}=TRUE WHERE id=$1 AND NOT ${flag}`, [
        task.id,
      ])
      if (!claim.rowCount) continue
      const en = task.language === 'en'
      const when = String(task.due_date).slice(0, 10) + (task.due_time ? ' ' + task.due_time : '')
      await pushToUser(task.user_id, {
        title:
          kind === '1h'
            ? en
              ? '⏰ Due within an hour'
              : '⏰ Срок меньше чем через час'
            : en
              ? '📅 Due tomorrow'
              : '📅 Срок в ближайшие сутки',
        body: cut(task.title, 140) + ' — ' + when,
        url: '/app/tasks',
        tag: 'task-' + task.id + '-' + kind,
      })
      totals[flag]++
    }
  }
  return totals
}
