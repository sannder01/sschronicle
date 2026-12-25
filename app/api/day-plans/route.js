import { api, json, readJson } from '@/lib/api'
import { createDayPlan, listDayPlans } from '@/lib/day-plans'

export const dynamic = 'force-dynamic'

export const GET = api(async (req, _context, { user }) =>
  json(await listDayPlans(user.id, new URL(req.url).searchParams.get('from'))),
)

export const POST = api(async (req, _context, { user }) =>
  json(await createDayPlan(user.id, await readJson(req, 8192)), 201),
)
