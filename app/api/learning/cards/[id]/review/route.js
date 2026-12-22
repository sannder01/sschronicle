import { api, json, readJson } from '@/lib/api'
import { reviewCard } from '@/lib/exams'
export const dynamic = 'force-dynamic'
export const POST = api(async (req, { params }, { user }) =>
  json(await reviewCard(user.id, params.id, await readJson(req, 1024))),
)
