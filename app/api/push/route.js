import { api, json, readJson } from '@/lib/api'
import { pushState, updatePrefs, addSubscription, removeSubscription } from '@/lib/push'
export const dynamic = 'force-dynamic'
export const GET = api(async (req, ctx, { user }) => json(await pushState(user.id)))
export const PATCH = api(async (req, ctx, { user }) =>
  json(await updatePrefs(user.id, await readJson(req, 4096))),
)
export const POST = api(async (req, ctx, { user }) =>
  json(await addSubscription(user.id, await readJson(req, 8192)), 201),
)
export const DELETE = api(async (req, ctx, { user }) =>
  json(await removeSubscription(user.id, await readJson(req, 8192))),
)
