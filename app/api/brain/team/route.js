import { api, json, readJson } from '@/lib/api'
import { getTeam, saveTeam } from '@/lib/brain/server'

export const dynamic = 'force-dynamic'

export const GET = api(async (_req, _context, { user }) => json(await getTeam(user.id)))

export const PUT = api(async (req, _context, { user }) =>
  json(await saveTeam(user.id, await readJson(req, 262144))),
)
