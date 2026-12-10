import { api, json } from '@/lib/api'
import { hubSummary } from '@/lib/hub.js'
export const GET = api(async (_req, _ctx, { user }) => json(await hubSummary(user.id)))
