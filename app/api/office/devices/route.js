// Device keys that can only report statuses. AI apps cannot create or remove them.
import { api, json, readJson, ApiError } from '@/lib/api'
import { createDevice, removeDevice } from '@/lib/office/server'
export const dynamic = 'force-dynamic'
const ownerOnly = (viaToken) => {
  if (viaToken) throw new ApiError(403, 'Manage devices on the site.', 'FORBIDDEN_FOR_TOKEN')
}
export const POST = api(async (req, _ctx, { user, viaToken }) => {
  ownerOnly(viaToken)
  return json(await createDevice(user.id, (await readJson(req, 1000)).name), 201)
})
export const DELETE = api(async (req, _ctx, { user, viaToken }) => {
  ownerOnly(viaToken)
  await removeDevice(user.id, new URL(req.url).searchParams.get('id') || '')
  return json({ ok: true })
})
