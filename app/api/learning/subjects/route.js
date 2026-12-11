import { api, json, readJson } from '@/lib/api'
import { listSubjects, createSubject } from '@/lib/learning-subjects'
export const dynamic = 'force-dynamic'
export const GET = api(async (req, ctx, { user }) => json(await listSubjects(user.id)))
export const POST = api(async (req, ctx, { user }) =>
  json(await createSubject(user.id, await readJson(req, 4000)), 201),
)
