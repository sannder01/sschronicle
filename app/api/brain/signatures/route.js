import { api, json, readJson } from '@/lib/api'
import { listSignatures, saveSignatures } from '@/lib/brain/signatures'
import { assertCanSync } from '@/lib/brain/format.mjs'

export const dynamic = 'force-dynamic'

export const GET = api(async (_req, _context, { user, ...allow }) =>
  json(await listSignatures(user.id, allow)),
)

export const POST = api(async (req, _context, { user, canSync, ...allow }) => {
  assertCanSync(canSync)
  return json(await saveSignatures(user.id, await readJson(req, 200000), allow))
})
