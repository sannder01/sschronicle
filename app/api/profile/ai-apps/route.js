// Apps connected through OAuth (ChatGPT, Claude…): list and disconnect.
import { api, json } from '@/lib/api'
import { listGrants, revokeGrant } from '@/lib/oauth'
export const dynamic = 'force-dynamic'
export const GET = api(async (_req, _ctx, { user }) => json(await listGrants(user.id)))
export const DELETE = api(async (req, _ctx, { user }) => {
  await revokeGrant(user.id, new URL(req.url).searchParams.get('id') || '')
  return json({ ok: true })
})
