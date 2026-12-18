// Calendar feeds: an LMS (Moodle, Google, …) iCal link or a one-off .ics file whose events
// become tasks with a deadline (source 'lms'). Re-syncing updates titles and dates of tasks
// that are not completed yet; tasks are never deleted by a sync.
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { query, transaction } from './db.js'
import { ApiError } from './api-error.js'
import { text } from './validation.js'
import { addDays, todayInZone, validTimezone } from './dates.js'
import { isTaskEvent, parseIcs } from './ics.mjs'

const MAX_FEEDS = 5
const MAX_BYTES = 3 * 1024 * 1024
const PAST_DAYS = 3,
  FUTURE_DAYS = 180

function privateAddress(ip) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number)
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    )
  }
  const v = ip.toLowerCase()
  if (v.startsWith('::ffff:')) return privateAddress(v.slice(7))
  return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v)
}

/** Checks a feed link: https (webcal:// is accepted and read over https), public host. */
export function feedUrl(value) {
  let raw = text(value, { field: 'url', max: 2000 })
  if (/^webcals?:\/\//i.test(raw)) raw = 'https://' + raw.replace(/^webcals?:\/\//i, '')
  let url
  try {
    url = new URL(raw)
  } catch {
    throw new ApiError(400, 'This is not a link.', 'BAD_URL')
  }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443'))
    throw new ApiError(400, 'Only https links are supported.', 'BAD_URL')
  return url
}

async function assertPublic(url) {
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true })
  if (!addresses.length || addresses.some((a) => privateAddress(a.address)))
    throw new ApiError(400, 'This address is not allowed.', 'BAD_URL')
}

/** Fetches a public https URL (≤3 redirects, each re-checked), at most 3 MB of text. */
export async function fetchCalendar(value) {
  let url = feedUrl(value)
  for (let hop = 0; hop < 4; hop++) {
    await assertPublic(url)
    let res
    try {
      res = await fetch(url, {
        redirect: 'manual',
        headers: { Accept: 'text/calendar, text/plain;q=0.8, */*;q=0.1' },
        signal: AbortSignal.timeout(12000),
      })
    } catch {
      throw new ApiError(502, 'Could not reach the calendar.', 'FEED_UNREACHABLE')
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = feedUrl(new URL(res.headers.get('location'), url).toString())
      continue
    }
    if (!res.ok) throw new ApiError(502, `The calendar answered ${res.status}.`, 'FEED_HTTP')
    const reader = res.body.getReader()
    const chunks = []
    let size = 0
    for (;;) {
      const { done, value: chunk } = await reader.read()
      if (done) break
      size += chunk.length
      if (size > MAX_BYTES) {
        reader.cancel().catch(() => {})
        throw new ApiError(413, 'The calendar is too large.', 'FEED_TOO_LARGE')
      }
      chunks.push(chunk)
    }
    const body = Buffer.concat(chunks).toString('utf8')
    if (!/BEGIN:VCALENDAR/i.test(body))
      throw new ApiError(422, 'This link is not a calendar (iCal).', 'NOT_ICAL')
    return body
  }
  throw new ApiError(502, 'Too many redirects.', 'FEED_HTTP')
}

async function userZone(userId) {
  const { rows } = await query("SELECT settings->>'timezone' AS tz FROM users WHERE id=$1", [
    userId,
  ])
  return validTimezone(rows[0]?.tz) ? rows[0].tz : 'UTC'
}

/** Creates or updates tasks from calendar text. Returns { created, updated, skipped }. */
export async function importEvents(userId, ics, prefix) {
  const timeZone = await userZone(userId)
  const today = todayInZone(timeZone)
  const from = addDays(today, -PAST_DAYS),
    to = addDays(today, FUTURE_DAYS)
  const events = parseIcs(ics, { timeZone, limit: 2000 }).filter(
    (e) => e.start && e.start.date >= from && e.start.date <= to && isTaskEvent(e),
  )
  const totals = { created: 0, updated: 0, skipped: 0, events: events.length }
  await transaction(async (client) => {
    for (const e of events.slice(0, 400)) {
      const title = (
        e.category && !e.title.includes(e.category) ? `${e.title} · ${e.category}` : e.title
      ).slice(0, 500)
      const { rows } = await client.query(
        `INSERT INTO tasks(user_id,title,due_date,due_time,priority,source,external_id,url)
         VALUES($1,$2,$3,$4,'medium','lms',$5,$6)
         ON CONFLICT(user_id,external_id) WHERE external_id IS NOT NULL DO UPDATE SET
           title=EXCLUDED.title, due_date=EXCLUDED.due_date, due_time=EXCLUDED.due_time,
           notified_1h=CASE WHEN tasks.due_date IS DISTINCT FROM EXCLUDED.due_date OR tasks.due_time IS DISTINCT FROM EXCLUDED.due_time THEN FALSE ELSE tasks.notified_1h END,
           notified_1d=CASE WHEN tasks.due_date IS DISTINCT FROM EXCLUDED.due_date OR tasks.due_time IS DISTINCT FROM EXCLUDED.due_time THEN FALSE ELSE tasks.notified_1d END,
           pushed_1h=CASE WHEN tasks.due_date IS DISTINCT FROM EXCLUDED.due_date OR tasks.due_time IS DISTINCT FROM EXCLUDED.due_time THEN FALSE ELSE tasks.pushed_1h END,
           pushed_1d=CASE WHEN tasks.due_date IS DISTINCT FROM EXCLUDED.due_date OR tasks.due_time IS DISTINCT FROM EXCLUDED.due_time THEN FALSE ELSE tasks.pushed_1d END,
           url=EXCLUDED.url, updated_at=NOW()
         WHERE NOT tasks.completed AND (tasks.title IS DISTINCT FROM EXCLUDED.title
           OR tasks.url IS DISTINCT FROM EXCLUDED.url
           OR tasks.due_date IS DISTINCT FROM EXCLUDED.due_date OR tasks.due_time IS DISTINCT FROM EXCLUDED.due_time)
         RETURNING (xmax = 0) AS inserted`,
        [userId, title, e.start.date, e.start.time, `${prefix}:${e.uid}`, e.url],
      )
      if (!rows[0]) totals.skipped++
      else if (rows[0].inserted) totals.created++
      else totals.updated++
    }
  })
  return totals
}

const PUBLIC = 'id,name,url,last_synced_at,last_error,imported,created_at'
/** The link carries the LMS's secret token: only the host is ever sent back. */
function show(row) {
  let host = ''
  try {
    host = new URL(row.url).host
  } catch {}
  const { url, ...rest } = row // eslint-disable-line no-unused-vars
  return { ...rest, id: Number(row.id), host }
}

export async function listFeeds(userId) {
  const { rows } = await query(
    `SELECT ${PUBLIC} FROM calendar_feeds WHERE user_id=$1 ORDER BY id`,
    [userId],
  )
  return rows.map(show)
}

export async function syncFeed(feed) {
  try {
    const ics = await fetchCalendar(feed.url)
    const totals = await importEvents(feed.user_id, ics, 'feed' + feed.id)
    await query(
      'UPDATE calendar_feeds SET last_synced_at=NOW(), last_error=NULL, imported=imported+$2 WHERE id=$1',
      [feed.id, totals.created],
    )
    return totals
  } catch (error) {
    await query('UPDATE calendar_feeds SET last_synced_at=NOW(), last_error=$2 WHERE id=$1', [
      feed.id,
      String(error?.code || 'FEED_ERROR').slice(0, 60),
    ])
    throw error
  }
}

export async function addFeed(userId, body) {
  const url = feedUrl(body?.url).toString()
  const name = body?.name ? text(body.name, { field: 'name', max: 80 }) : 'LMS'
  // read it once before saving, so a wrong link is reported right away
  const ics = await fetchCalendar(url)
  const { rows } = await query(
    `INSERT INTO calendar_feeds(user_id,url,name) SELECT $1,$2,$3
     WHERE (SELECT COUNT(*) FROM calendar_feeds WHERE user_id=$1) < $4 RETURNING *`,
    [userId, url, name, MAX_FEEDS],
  )
  if (!rows[0]) throw new ApiError(409, 'Too many calendars.', 'LIMIT_REACHED')
  const feed = rows[0]
  const totals = await importEvents(userId, ics, 'feed' + feed.id)
  await query('UPDATE calendar_feeds SET last_synced_at=NOW(), imported=$2 WHERE id=$1', [
    feed.id,
    totals.created,
  ])
  return { feed: (await listFeeds(userId)).find((f) => f.id === Number(feed.id)), ...totals }
}

export async function syncUserFeed(userId, id) {
  const { rows } = await query('SELECT * FROM calendar_feeds WHERE id=$1 AND user_id=$2', [
    Number(id) || 0,
    userId,
  ])
  if (!rows[0]) throw new ApiError(404, 'Calendar not found.', 'NOT_FOUND')
  const totals = await syncFeed(rows[0])
  return { feed: (await listFeeds(userId)).find((f) => f.id === Number(id)), ...totals }
}

/**
 * Deletes imported tasks whose external_id starts with `prefix` ('' = every LMS task).
 * XP already earned for completed ones is kept: it moves to xp_kept before the delete.
 */
async function removeImportedTasks(client, userId, prefix) {
  const pattern = prefix ? prefix.replace(/[\\%_]/g, '\\$&') + ':%' : '%'
  const { rows } = await client.query(
    `SELECT COALESCE(SUM(CASE priority WHEN 'high' THEN 50 WHEN 'medium' THEN 25 ELSE 10 END)
       FILTER (WHERE completed AND completed_at IS NOT NULL),0)::int AS xp
     FROM tasks WHERE user_id=$1 AND external_id IS NOT NULL AND external_id LIKE $2`,
    [userId, pattern],
  )
  if (rows[0].xp > 0)
    await client.query(
      `INSERT INTO xp_kept(user_id,xp) VALUES($1,$2)
       ON CONFLICT(user_id) DO UPDATE SET xp=xp_kept.xp+EXCLUDED.xp, updated_at=NOW()`,
      [userId, rows[0].xp],
    )
  const deleted = await client.query(
    'DELETE FROM tasks WHERE user_id=$1 AND external_id IS NOT NULL AND external_id LIKE $2',
    [userId, pattern],
  )
  return { deleted: deleted.rowCount, kept_xp: rows[0].xp }
}

/** Disconnects a calendar and deletes the tasks it imported (earned XP stays). */
export async function deleteFeed(userId, id) {
  return transaction(async (client) => {
    const { rows } = await client.query(
      'DELETE FROM calendar_feeds WHERE id=$1 AND user_id=$2 RETURNING id',
      [Number(id) || 0, userId],
    )
    if (!rows.length) throw new ApiError(404, 'Calendar not found.', 'NOT_FOUND')
    return removeImportedTasks(client, userId, 'feed' + rows[0].id)
  })
}

/** Deletes every imported task (links and .ics files); earned XP stays. */
export async function deleteAllImported(userId) {
  return transaction((client) => removeImportedTasks(client, userId, ''))
}

/** One-off import of an uploaded .ics file. */
export async function importFile(userId, body) {
  const ics = typeof body?.ics === 'string' ? body.ics : ''
  if (!/BEGIN:VCALENDAR/i.test(ics))
    throw new ApiError(422, 'This is not an .ics file.', 'NOT_ICAL')
  return importEvents(userId, ics, 'file')
}

/** Cron: re-reads feeds not synced for 3 hours. */
export async function syncStaleFeeds({ deadline = Infinity, max = 5 } = {}) {
  const { rows } = await query(
    `SELECT * FROM calendar_feeds WHERE last_synced_at IS NULL OR last_synced_at < NOW()-INTERVAL '3 hours'
     ORDER BY last_synced_at NULLS FIRST LIMIT $1`,
    [max],
  )
  let synced = 0
  for (const feed of rows) {
    if (Date.now() > deadline) break
    try {
      await syncFeed(feed)
      synced++
    } catch {
      // stored in last_error
    }
  }
  return synced
}
