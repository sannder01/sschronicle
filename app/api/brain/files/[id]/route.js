import { api, json } from '@/lib/api'
import { deleteBrainFile, getBrainFile } from '@/lib/brain/server'
import { assertCanSync } from '@/lib/brain/format.mjs'

export const dynamic = 'force-dynamic'

export const GET = api(async (_req, { params }, { user, ...allow }) =>
  json(await getBrainFile(user.id, params.id, allow)),
)

export const DELETE = api(async (req, { params }, { user, canSync, ...allow }) => {
  assertCanSync(canSync)
  return json(
    await deleteBrainFile(
      user.id,
      params.id,
      new URL(req.url).searchParams.get('version') ?? NaN,
      allow,
    ),
  )
})
