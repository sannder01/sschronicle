import { api, json, readJson, ApiError } from '@/lib/api'
import { roomOf, startUpload } from '@/lib/room'

export const dynamic = 'force-dynamic'

export const GET = api(async (_req, _context, { user }) => {
  const room = await roomOf(user.id)
  if (!room) throw new ApiError(404, 'Room not found.', 'NOT_FOUND')
  return json(room)
})
export const POST = api(async (req, _context, { user }) =>
  json(await startUpload(user.id, await readJson(req, 8192)), 201),
)
