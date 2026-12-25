import { api, json, readJson } from '@/lib/api'
import { saveBrainFile } from '@/lib/brain/server'
import { assertCanSync } from '@/lib/brain/format.mjs'

export const dynamic = 'force-dynamic'

export const PUT = api(async (req, _context, { user, canSync, ...allow }) => {
  assertCanSync(canSync)
  return json(await saveBrainFile(user.id, await readJson(req, 420000), allow))
})
