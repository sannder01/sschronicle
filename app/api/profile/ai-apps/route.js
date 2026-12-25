// Apps connected through OAuth (ChatGPT, Claude…): list and disconnect.
import { api, json, readJson, ApiError } from '@/lib/api'
import { listGrants, revokeGrant, createKey, updateGrant } from '@/lib/oauth'
export const dynamic = 'force-dynamic'
export const GET = api(async (_req, _ctx, { user }) => json(await listGrants(user.id)))
export const DELETE = api(async (req, _ctx, { user }) => {
  await revokeGrant(user.id, new URL(req.url).searchParams.get('id') || '')
  return json({ ok: true })
})
// Another choice of sections for a connection that already works: { id, sections, computer }.
export const PATCH = api(async (req, _ctx, { user }) => {
  const body = await readJson(req, 2000)
  if (!Array.isArray(body.sections) || typeof body.computer !== 'boolean')
    throw new ApiError(400, 'Expected sections and computer.', 'VALIDATION_ERROR')
  await updateGrant(user.id, body.id, body)
  return json(await listGrants(user.id))
})
// A personal key for an agent prompt: { name, read_only, computer, sections }. The key is returned once.
export const POST = api(async (req, _ctx, { user }) => {
  const body = await readJson(req, 2000)
  return json(
    await createKey(user.id, {
      name: body.name,
      readOnly: body.read_only === true,
      computer: body.computer === true,
      sections: body.sections,
    }),
    201,
  )
})
