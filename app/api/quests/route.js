import { api, json } from '@/lib/api'
import { questBoard } from '@/lib/quests-server'

export const dynamic = 'force-dynamic'
export const GET = api(async (req, context, { user }) => json(await questBoard(user.id)))
