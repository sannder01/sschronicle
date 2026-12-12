import { api, json } from '@/lib/api'
import { syncUserFeed, deleteFeed } from '@/lib/calendar-feeds'
export const dynamic = 'force-dynamic'
export const maxDuration = 30
/** Re-reads the calendar now. */
export const POST = api(async (req, { params }, { user }) =>
  json(await syncUserFeed(user.id, params.id)),
)
export const DELETE = api(async (req, { params }, { user }) => {
  return json({ ok: true, ...(await deleteFeed(user.id, params.id)) })
})
