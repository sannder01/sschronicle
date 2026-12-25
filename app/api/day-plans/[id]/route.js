import { api, json, readJson } from '@/lib/api'
import { deleteDayPlan, updateDayPlan } from '@/lib/day-plans'

export const dynamic = 'force-dynamic'

export const PATCH = api(async (req, { params }, { user }) =>
  json(await updateDayPlan(user.id, params.id, await readJson(req, 8192))),
)

export const DELETE = api(async (_req, { params }, { user }) =>
  json(await deleteDayPlan(user.id, params.id)),
)
