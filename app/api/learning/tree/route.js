import { api, json } from '@/lib/api'
import { learningTree } from '@/lib/learning-docs'
export const dynamic = 'force-dynamic'
export const GET = api(async (req, ctx, { user }) => json(await learningTree(user.id)))
