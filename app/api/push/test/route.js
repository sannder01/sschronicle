import { api, json, readJson, ApiError } from '@/lib/api'
import { query } from '@/lib/db'
import { pushToUser } from '@/lib/push'
import { buildDigest } from '@/lib/digest'
import { validTimezone } from '@/lib/dates'
export const dynamic = 'force-dynamic'

/** Sends today's digest (or a plain test) to the user's own devices right now. */
export const POST = api(async (req, ctx, { user }) => {
  const body = await readJson(req, 1024)
  const { rows } = await query(
    "SELECT settings->>'timezone' AS timezone, settings->>'language' AS language FROM users WHERE id=$1",
    [user.id],
  )
  const timezone = validTimezone(rows[0]?.timezone) ? rows[0].timezone : 'UTC'
  const message =
    body?.kind === 'digest'
      ? { ...(await buildDigest(user.id, { timezone, language: rows[0]?.language })), url: '/app' }
      : {
          title: 'Chronicle',
          body:
            rows[0]?.language === 'en'
              ? 'Notifications work on this device.'
              : 'Уведомления на этом устройстве работают 👍',
          url: '/app/profile',
        }
  const delivered = await pushToUser(user.id, { ...message, tag: 'test' })
  if (!delivered) throw new ApiError(409, 'No device accepted the notification.', 'NO_DEVICES')
  return json({ ok: true, delivered })
})
