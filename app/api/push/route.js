import { api, json, readJson, ApiError } from '@/lib/api'
import { currentSessionToken } from '@/lib/auth'
import { pushState, updatePrefs, addSubscription, removeSubscription } from '@/lib/push'
export const dynamic = 'force-dynamic'
export const GET = api(async (req, ctx, { user }) => json(await pushState(user.id)))
export const PATCH = api(async (req, ctx, { user }) =>
  json(await updatePrefs(user.id, await readJson(req, 4096))),
)
// Only a browser that is signed in: an AI app has no device to send reminders to.
export const POST = api(async (req, ctx, { user, viaToken }) => {
  if (viaToken)
    throw new ApiError(403, 'AI apps cannot use this part of Chronicle.', 'FORBIDDEN_FOR_TOKEN')
  return json(
    await addSubscription(user.id, await readJson(req, 8192), await currentSessionToken()),
    201,
  )
})
export const DELETE = api(async (req, ctx, { user }) =>
  json(await removeSubscription(user.id, await readJson(req, 8192))),
)
