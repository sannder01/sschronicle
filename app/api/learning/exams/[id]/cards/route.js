import { api, json, readJson } from '@/lib/api'
import { addCards } from '@/lib/exams'
export const dynamic = 'force-dynamic'
export const POST = api(async (req, { params }, { user }) =>
  json(await addCards(user.id, params.id, await readJson(req, 300000)), 201),
)
