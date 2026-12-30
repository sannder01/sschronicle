import { api, json } from '@/lib/api'
import { finishUpload } from '@/lib/room'

export const dynamic = 'force-dynamic'

export const POST = api(async (_req, { params }, { user }) => {
  await finishUpload(user.id, params.pack)
  return json({ ok: true })
})
