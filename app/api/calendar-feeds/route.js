import { api, json, readJson } from '@/lib/api'
import { listFeeds, addFeed } from '@/lib/calendar-feeds'
export const dynamic = 'force-dynamic'
export const maxDuration = 30
export const GET = api(async (req, ctx, { user }) => json(await listFeeds(user.id)))
export const POST = api(async (req, ctx, { user }) =>
  json(await addFeed(user.id, await readJson(req, 4096)), 201),
)
