import { api, json } from '@/lib/api'
import { listPublishedExperiments } from '@/lib/experiments.js'
export const GET = api(
  async (req) => {
    const p = new URL(req.url).searchParams
    return json(
      await listPublishedExperiments({
        tag: p.get('tag'),
        q: p.get('q'),
        cursor: p.get('cursor'),
        limit: p.get('limit') ?? 20,
      }),
    )
  },
  { auth: false, csrf: false },
)
