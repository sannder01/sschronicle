import { api, json, readJson, ApiError } from '@/lib/api'
import { positiveId } from '@/lib/validation'
import { getExperiment, updateExperiment, deleteExperiment } from '@/lib/experiments.js'
export const GET = api(async (_req, { params }, { user }) => {
  const row = await getExperiment(user.id, positiveId(params.id))
  if (!row) throw new ApiError(404, 'Experiment not found.', 'NOT_FOUND')
  return json(row)
})
export const PATCH = api(async (req, { params }, { user }) =>
  json(await updateExperiment(user.id, positiveId(params.id), await readJson(req, 1600000))),
)
export const DELETE = api(async (_req, { params }, { user }) => {
  await deleteExperiment(user.id, positiveId(params.id))
  return new Response(null, { status: 204 })
})
