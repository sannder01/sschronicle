import { api, json, readJson, ApiError } from '@/lib/api'
import { customQuestInput } from '@/lib/quests'
import { questBoard, createCustomQuest } from '@/lib/quests-server'

export const dynamic = 'force-dynamic'
export const GET = api(async (req, context, { user }) => json(await questBoard(user.id)))
export const POST = api(async (req, context, { user }) => {
  const input = customQuestInput(await readJson(req, 8192))
  if (input.error) throw new ApiError(400, 'Invalid ' + input.error + '.', 'VALIDATION_ERROR')
  return json(await createCustomQuest(user.id, input), 201)
})
