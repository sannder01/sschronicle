import { api, json, readJson } from '@/lib/api'
import { focusSummary, recordFocus } from '@/lib/focus'
export const dynamic = 'force-dynamic'
export const GET = api(async (req, ctx, { user }) => json(await focusSummary(user.id)))
export const POST = api(async (req, ctx, { user }) =>
  json(await recordFocus(user.id, await readJson(req, 2048)), 201),
)
