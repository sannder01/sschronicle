import { api, json, readJson } from '@/lib/api'
import { getDoc, updateDoc, deleteDoc, DOC_BODY_BYTES } from '@/lib/learning-docs'
export const dynamic = 'force-dynamic'
export const GET = api(async (req, { params }, { user }) => json(await getDoc(user.id, params.id)))
export const PATCH = api(async (req, { params }, { user }) =>
  json(await updateDoc(user.id, params.id, await readJson(req, DOC_BODY_BYTES))),
)
export const DELETE = api(async (req, { params }, { user }) => {
  await deleteDoc(user.id, params.id)
  return json({ ok: true })
})
