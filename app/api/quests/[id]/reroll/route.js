import { api, json } from '@/lib/api'
import { positiveId } from '@/lib/validation'
import { rerollDailyQuest } from '@/lib/quests-server'

export const dynamic = 'force-dynamic'
export const POST = api(async (req, { params }, { user }) =>
  json(await rerollDailyQuest(user.id, positiveId(params.id))),
)
