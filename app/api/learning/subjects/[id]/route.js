import { api, json, readJson } from '@/lib/api'
import { updateSubject, deleteSubject } from '@/lib/learning-subjects'
export const dynamic = 'force-dynamic'
export const PATCH = api(async (req, { params }, { user }) =>
  json(await updateSubject(user.id, params.id, await readJson(req, 4000))),
)
export const DELETE = api(async (req, { params }, { user }) => {
  await deleteSubject(user.id, params.id)
  return json({ ok: true })
})
