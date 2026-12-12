// Web push: subscriptions of a user's browsers/devices, notification preferences, delivery.
// VAPID keys: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY if set, otherwise a key pair the server
// generates once and keeps in app_secrets (so nothing has to be copied into the hosting).
import webpush from 'web-push'
import { query } from './db.js'
import { ApiError } from './api-error.js'
import { boolean, text, time } from './validation.js'

const MAX_DEVICES = 10

let cached = null
/** The VAPID key pair: environment first, then the stored one, created on first use. */
export async function vapidKeys() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)
    return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }
  if (cached) return cached
  const read = async () => {
    const { rows } = await query("SELECT value FROM app_secrets WHERE key='vapid'")
    return rows[0] ? JSON.parse(rows[0].value) : null
  }
  let keys = await read()
  if (!keys) {
    const fresh = webpush.generateVAPIDKeys()
    // two servers starting at once: the first insert wins and both read it back
    await query(
      "INSERT INTO app_secrets(key,value) VALUES('vapid',$1) ON CONFLICT(key) DO NOTHING",
      [JSON.stringify({ publicKey: fresh.publicKey, privateKey: fresh.privateKey })],
    )
    keys = await read()
  }
  cached = keys
  return keys
}

/** Push services want an https URL or a mailto: contact for the sender. */
function subject() {
  for (const v of [process.env.VAPID_SUBJECT, process.env.NEXTAUTH_URL])
    if (v && /^(https:\/\/|mailto:)/.test(v)) return v
  return 'mailto:admin@example.com'
}

let configuredFor = null
async function setup() {
  const keys = await vapidKeys()
  if (configuredFor !== keys.publicKey) {
    webpush.setVapidDetails(
      subject(),
      keys.publicKey,
      keys.privateKey,
    )
    configuredFor = keys.publicKey
  }
}

const PREF_COLS = 'digest_enabled,digest_time,deadline_1d,deadline_1h'
const DEFAULT_PREFS = {
  digest_enabled: true,
  digest_time: '07:30',
  deadline_1d: true,
  deadline_1h: true,
}

export async function pushState(userId) {
  const [subs, prefs] = await Promise.all([
    query('SELECT id,device,created_at FROM push_subscriptions WHERE user_id=$1 ORDER BY id', [
      userId,
    ]),
    query(`SELECT ${PREF_COLS} FROM notify_prefs WHERE user_id=$1`, [userId]),
  ])
  return {
    configured: true,
    public_key: (await vapidKeys()).publicKey,
    devices: subs.rows.map((r) => ({ ...r, id: Number(r.id) })),
    prefs: { ...DEFAULT_PREFS, ...(prefs.rows[0] || {}) },
  }
}

export async function updatePrefs(userId, body) {
  const out = {}
  for (const key of ['digest_enabled', 'deadline_1d', 'deadline_1h'])
    if (body?.[key] !== undefined) out[key] = boolean(body[key], key)
  if (body?.digest_time !== undefined) {
    out.digest_time = time(body.digest_time, 'digest_time')
    if (!out.digest_time) throw new ApiError(400, 'Invalid digest_time.', 'VALIDATION_ERROR')
  }
  const keys = Object.keys(out)
  if (!keys.length) throw new ApiError(400, 'Nothing to update.', 'VALIDATION_ERROR')
  const cols = keys.join(','),
    params = keys.map((_, i) => '$' + (i + 2)).join(','),
    sets = keys.map((k) => `${k}=EXCLUDED.${k}`).join(',')
  await query(
    `INSERT INTO notify_prefs(user_id,${cols}) VALUES($1,${params})
     ON CONFLICT(user_id) DO UPDATE SET ${sets},updated_at=NOW()`,
    [userId, ...keys.map((k) => out[k])],
  )
  return pushState(userId)
}

function subscription(body) {
  const s = body?.subscription
  const endpoint = text(s?.endpoint, { field: 'endpoint', max: 1000 })
  let url
  try {
    url = new URL(endpoint)
  } catch {
    url = null
  }
  if (!url || url.protocol !== 'https:')
    throw new ApiError(400, 'Invalid endpoint.', 'VALIDATION_ERROR')
  return {
    endpoint,
    p256dh: text(s?.keys?.p256dh, { field: 'p256dh', max: 200 }),
    auth: text(s?.keys?.auth, { field: 'auth', max: 100 }),
    device: typeof body.device === 'string' ? body.device.slice(0, 120) : '',
  }
}

export async function addSubscription(userId, body) {
  const s = subscription(body)
  const { rows } = await query(
    `INSERT INTO push_subscriptions(user_id,endpoint,p256dh,auth,device)
     SELECT $1,$2,$3,$4,$5
     WHERE (SELECT COUNT(*) FROM push_subscriptions WHERE user_id=$1 AND endpoint<>$2) < $6
     ON CONFLICT(endpoint) DO UPDATE SET user_id=EXCLUDED.user_id,p256dh=EXCLUDED.p256dh,
       auth=EXCLUDED.auth,device=EXCLUDED.device
     RETURNING id`,
    [userId, s.endpoint, s.p256dh, s.auth, s.device, MAX_DEVICES],
  )
  if (!rows[0]) throw new ApiError(409, 'Too many devices.', 'LIMIT_REACHED')
  return pushState(userId)
}

export async function removeSubscription(userId, body) {
  if (body?.id !== undefined)
    await query('DELETE FROM push_subscriptions WHERE id=$1 AND user_id=$2', [
      Number(body.id) || 0,
      userId,
    ])
  else
    await query('DELETE FROM push_subscriptions WHERE endpoint=$1 AND user_id=$2', [
      text(body?.endpoint, { field: 'endpoint', max: 1000 }),
      userId,
    ])
  return pushState(userId)
}

/**
 * Sends one notification to every device of the user. Gone devices (404/410) are removed.
 * Returns how many devices accepted it.
 */
export async function pushToUser(userId, { title, body, url = '/app', tag }) {
  await setup()
  const { rows } = await query(
    'SELECT id,endpoint,p256dh,auth FROM push_subscriptions WHERE user_id=$1',
    [userId],
  )
  const payload = JSON.stringify({ title, body, url, tag })
  let delivered = 0
  for (const sub of rows) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        { TTL: 6 * 3600, timeout: 10000 },
      )
      delivered++
      await query('UPDATE push_subscriptions SET last_sent_at=NOW() WHERE id=$1', [sub.id])
    } catch (error) {
      if (error?.statusCode === 404 || error?.statusCode === 410)
        await query('DELETE FROM push_subscriptions WHERE id=$1', [sub.id])
      else console.error('[push]', error?.statusCode || error?.name)
    }
  }
  return delivered
}
