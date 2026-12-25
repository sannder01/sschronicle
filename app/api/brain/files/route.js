import { api, json, readJson } from '@/lib/api'
import { saveBrainFile } from '@/lib/brain/server'

export const dynamic = 'force-dynamic'

export const PUT = api(async (req, _context, { user }) =>
  json(await saveBrainFile(user.id, await readJson(req, 420000))),
)
