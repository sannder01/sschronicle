import { api, json, readJson } from '@/lib/api'
import { getExam, updateExam, deleteExam } from '@/lib/exams'
export const dynamic = 'force-dynamic'
export const GET = api(async (req, { params }, { user }) => json(await getExam(user.id, params.id)))
export const PATCH = api(async (req, { params }, { user }) =>
  json(await updateExam(user.id, params.id, await readJson(req, 4000))),
)
export const DELETE = api(async (req, { params }, { user }) => {
  await deleteExam(user.id, params.id)
  return json({ ok: true })
})
