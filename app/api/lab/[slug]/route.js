import { api, json, ApiError } from '@/lib/api'
import { getPublishedExperiment } from '@/lib/experiments.js'
export const GET = api(
  async (_req, { params }) => {
    const item = await getPublishedExperiment(params.slug)
    if (!item) throw new ApiError(404, 'Experiment not found.', 'NOT_FOUND')
    return json(item)
  },
  { auth: false, csrf: false },
)
