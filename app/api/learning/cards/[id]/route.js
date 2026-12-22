import { api, json, readJson } from '@/lib/api'
import { updateCard, deleteCard } from '@/lib/exams'
export const dynamic = 'force-dynamic'
export const PATCH = api(async (req, { params }, { user }) =>
  json(await updateCard(user.id, params.id, await readJson(req, 16000))),
)
export const DELETE = api(async (req, { params }, { user }) => {
  await deleteCard(user.id, params.id)
  return json({ ok: true })
})
