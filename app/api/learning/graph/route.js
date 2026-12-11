import { api, json } from '@/lib/api'
import { learningGraph } from '@/lib/learning-docs'
export const dynamic = 'force-dynamic'
export const GET = api(async (req, ctx, { user }) => json(await learningGraph(user.id)))
