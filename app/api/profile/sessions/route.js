import { api, json, ApiError } from '@/lib/api'
import { currentSessionToken } from '@/lib/auth'
import { transaction } from '@/lib/db'
import { revokeAll } from '@/lib/oauth'

/**
 * Signs out every other device; their notifications stop too. `?ai_apps=1` also disconnects all
 * AI apps and keys.
 */
export const DELETE = api(async (req, context, { user }) => {
  const token = await currentSessionToken()
  if (!token) throw new ApiError(401, 'Please sign in again.', 'UNAUTHORIZED')
  const revoked = await transaction(async (client) => {
    // devices saved before notifications were tied to a session; this one signs up again itself
    await client.query(
      `DELETE FROM push_subscriptions WHERE user_id=$1 AND session_id IS DISTINCT FROM
         (SELECT id FROM sessions WHERE session_token=$2)`,
      [user.id, token],
    )
    return client.query('DELETE FROM sessions WHERE user_id=$1 AND session_token<>$2', [
      user.id,
      token,
    ])
  })
  const apps = new URL(req.url).searchParams.get('ai_apps') === '1' ? await revokeAll(user.id) : 0
  return json({ ok: true, revoked: revoked.rowCount, ai_apps: apps })
})
