import { api, json, readJson } from '@/lib/api'
import { listDocs, createDoc, DOC_BODY_BYTES } from '@/lib/learning-docs'
export const dynamic = 'force-dynamic'
export const GET = api(async (req, ctx, { user }) => {
  const q = new URL(req.url).searchParams.get('q')?.trim()
  return json(await listDocs(user.id, { q: q || undefined }))
})
export const POST = api(async (req, ctx, { user }) =>
  json(await createDoc(user.id, await readJson(req, DOC_BODY_BYTES)), 201),
)
