// Morning digest and deadline reminders sent as web push, run by /api/cron/notify.
import { query } from './db.js'
import { todayInZone, weekday, validTimezone } from './dates.js'
import { pushToUser } from './push.js'
import { reviewsDue } from './exams.js'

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
  const [classes, plans, due, reviews] = await Promise.all([
    query(
      `SELECT title,start_min,room FROM timetable_entries WHERE user_id=$1 AND weekday=$2
       UNION ALL SELECT title,start_min,room FROM day_plans WHERE user_id=$1 AND day=$3 AND NOT done
       ORDER BY start_min,title`,
      [userId, weekday(today) + 1, today],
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
    reviewsDue(userId, today),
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
  if (reviews.length)
    lines.push(
      (en ? '🎓 Review: ' : '🎓 Повторить: ') +
        list(
          reviews.map((exam) => {
            const left = exam.days_left
            const when =
              left === null
                ? ''
                : left === 0
                  ? en
                    ? ', exam today'
                    : ', экзамен сегодня'
                  : en
                    ? `, ${left} d left`
                    : `, осталось ${left} дн`
            return `${exam.title} (${exam.due}${when})`
          }),
        ),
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
    counts: {
      classes: classes.rows.length,
      plans: plans.rows.length,
      deadlines: deadlines.length,
      reviews: reviews.length,
    },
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

/** "In 2 h 5 min" / "Через 2 ч 5 мин": time left until a deadline. */
export function timeLeft(minutes, en = false) {
  const d = Math.floor(minutes / 1440),
    h = Math.floor((minutes % 1440) / 60),
    m = minutes % 60
  const parts = []
  if (d) parts.push(d + (en ? ' d' : ' дн'))
  if (h) parts.push(h + (en ? ' h' : ' ч'))
  if (m && !d) parts.push(m + (en ? ' min' : ' мин'))
  return (en ? 'In ' : 'Через ') + (parts.join(' ') || (en ? '1 min' : '1 мин'))
}

// A reminder still goes out this long after its moment, in case a scheduler run was late.
const GRACE_MINUTES = 30

/**
 * Deadline reminders at the times each user picked (minutes before the deadline, 0 = at it).
 * Each one is sent once per task and deadline; when several are due together, only the
 * nearest to the deadline is shown.
 */
export async function sendDeadlineReminders({ deadline = Infinity, now = null } = {}) {
  const totals = { reminders: 0 }
  const { rows } = await query(
    `SELECT t.id,t.user_id,t.title,t.due_date,t.due_time,u.settings->>'language' AS language,
       d.at,r.m
     FROM tasks t JOIN users u ON u.id=t.user_id
     LEFT JOIN notify_prefs np ON np.user_id=t.user_id
     CROSS JOIN LATERAL (SELECT (t.due_date + CASE WHEN t.due_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       THEN t.due_time::time ELSE TIME '23:59' END)
       AT TIME ZONE COALESCE(u.settings->>'timezone','UTC') AS at) d
     CROSS JOIN LATERAL unnest(COALESCE(np.reminders, ARRAY[1440,60])) r(m)
     WHERE NOT t.completed AND t.due_date IS NOT NULL
       AND NOT (r.m < 60 AND t.due_time IS NULL)
       AND EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id=t.user_id)
       AND COALESCE($1::timestamptz,NOW()) >= d.at - make_interval(mins => r.m)
       AND COALESCE($1::timestamptz,NOW()) < d.at - make_interval(mins => r.m) + make_interval(mins => ${GRACE_MINUTES})
       AND NOT EXISTS (SELECT 1 FROM reminders_sent s
         WHERE s.task_id=t.id AND s.minutes=r.m AND s.due_at=d.at)
     ORDER BY d.at, t.id, r.m LIMIT 300`,
    [now],
  )
  const byTask = new Map()
  for (const row of rows) {
    if (!byTask.has(row.id)) byTask.set(row.id, { task: row, minutes: [] })
    byTask.get(row.id).minutes.push(row.m)
  }
  for (const { task, minutes } of byTask.values()) {
    if (Date.now() > deadline) break
    const claim = await query(
      `INSERT INTO reminders_sent(task_id,minutes,due_at)
       SELECT $1,m,$3 FROM unnest($2::int[]) m ON CONFLICT DO NOTHING RETURNING minutes`,
      [task.id, minutes, task.at],
    )
    if (!claim.rows.length) continue
    const en = task.language === 'en'
    const left = Math.round((new Date(task.at) - (now ? new Date(now) : new Date())) / 60000)
    const when = String(task.due_date).slice(0, 10) + (task.due_time ? ' ' + task.due_time : '')
    await pushToUser(task.user_id, {
      title: left <= 0 ? (en ? '⏰ Due now' : '⏰ Срок наступил') : '⏰ ' + timeLeft(left, en),
      body: cut(task.title, 140) + ' — ' + when,
      url: '/app/tasks',
      tag: 'task-' + task.id + '-' + Math.min(...minutes),
    })
    totals.reminders++
  }
  return totals
}
