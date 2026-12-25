// Who is in the office right now, and the connected devices.
import { api, json, ApiError } from '@/lib/api'
import { officeOf } from '@/lib/office/server'
export const dynamic = 'force-dynamic'
export const GET = api(async (_req, _ctx, { user, viaToken }) => {
  if (viaToken) throw new ApiError(403, 'Open the office on the site.', 'FORBIDDEN_FOR_TOKEN')
  return json(await officeOf(user.id))
})
