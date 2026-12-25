import { api, json, readJson } from '@/lib/api'
import { getTeam, saveTeam } from '@/lib/brain/server'
import { assertCanSync } from '@/lib/brain/format.mjs'

export const dynamic = 'force-dynamic'

export const GET = api(async (_req, _context, { user }) => json(await getTeam(user.id)))

export const PUT = api(async (req, _context, { user, canSync }) => {
  assertCanSync(canSync)
  return json(await saveTeam(user.id, await readJson(req, 262144)))
})
