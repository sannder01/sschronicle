import { api, json, readJson } from '@/lib/api'
import { listExams, createExam } from '@/lib/exams'
export const dynamic = 'force-dynamic'
export const GET = api(async (req, ctx, { user }) => json(await listExams(user.id)))
export const POST = api(async (req, ctx, { user }) =>
  json(await createExam(user.id, await readJson(req, 4000)), 201),
)
