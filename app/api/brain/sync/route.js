import { api, json, readJson } from '@/lib/api'
import { syncBrain } from '@/lib/brain/server'

export const dynamic = 'force-dynamic'

export const POST = api(async (req, _context, { user, ...allow }) =>
  json(await syncBrain(user.id, await readJson(req, 65536), allow)),
)
