import { api, json, readJson, ApiError } from '@/lib/api'
import { createExperiment, listExperiments } from '@/lib/experiments.js'
export const GET = api(async (req, _ctx, { user }) => {
  const u = new URL(req.url),
    status = u.searchParams.get('status'),
    tag = u.searchParams.get('tag'),
    q = u.searchParams.get('q')
  if (status && !['draft', 'published'].includes(status))
    throw new ApiError(400, 'Invalid status.', 'INVALID_STATUS')
  return json(await listExperiments(user.id, { status, tag, q }))
})
export const POST = api(async (req, _ctx, { user }) =>
  json(await createExperiment(user.id, await readJson(req, 1600000)), 201),
)
