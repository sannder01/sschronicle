import { api, json, readJson } from '@/lib/api'
import { positiveId, boolean } from '@/lib/validation'
import { setQuestDone, deleteCustomQuest } from '@/lib/quests-server'

export const dynamic = 'force-dynamic'
export const PATCH = api(async (req, { params }, { user }) => {
  const body = await readJson(req, 1024)
  return json(await setQuestDone(user.id, positiveId(params.id), boolean(body.done, 'done')))
})
export const DELETE = api(async (req, { params }, { user }) => {
  await deleteCustomQuest(user.id, positiveId(params.id))
  return json({ ok: true })
})
