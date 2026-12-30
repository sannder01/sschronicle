import { api, json } from '@/lib/api'
import { partOf, readBytes, savePart } from '@/lib/room'

export const dynamic = 'force-dynamic'

export const GET = api(async (_req, { params }, { user }) => {
  const data = await partOf(user.id, params.pack, params.part)
  return new Response(data, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(data.byteLength),
      // a new room gets a new address, so the owner's browser may keep this one
      'Cache-Control': 'private, max-age=31536000, immutable',
      Vary: 'Cookie',
    },
  })
})
export const PUT = api(async (req, { params }, { user }) => {
  await savePart(user.id, params.pack, params.part, await readBytes(req))
  return json({ ok: true })
})
