// Apps connected through OAuth (ChatGPT, Claude…): list and disconnect.
import { api, json, readJson } from '@/lib/api'
import { listGrants, revokeGrant, createKey } from '@/lib/oauth'
export const dynamic = 'force-dynamic'
export const GET = api(async (_req, _ctx, { user }) => json(await listGrants(user.id)))
export const DELETE = api(async (req, _ctx, { user }) => {
  await revokeGrant(user.id, new URL(req.url).searchParams.get('id') || '')
  return json({ ok: true })
})
// A personal key for an agent prompt: { name, read_only, computer }. The key is returned once.
export const POST = api(async (req, _ctx, { user }) => {
  const body = await readJson(req, 2000)
  return json(
    await createKey(user.id, {
      name: body.name,
      readOnly: body.read_only === true,
      computer: body.computer === true,
    }),
    201,
  )
})
