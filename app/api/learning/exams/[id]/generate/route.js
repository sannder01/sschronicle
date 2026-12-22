import { api, json, readJson } from '@/lib/api'
import { ApiError } from '@/lib/api-error.js'
import { resolveAiConfig } from '@/lib/ai-config.js'
import { consumeRateLimit } from '@/lib/rate-limit'
import { examSource } from '@/lib/exams'
import { requestStudyCards } from '@/lib/learning-ai'
export const dynamic = 'force-dynamic'
export const maxDuration = 60
/** Suggests cards from one part of a document. Nothing is saved: the user picks what to keep. */
export const POST = api(async (req, { params }, { user }) => {
  const config = await resolveAiConfig(user.id)
  if (!config) throw new ApiError(503, 'AI assistant is not configured.', 'AI_NOT_CONFIGURED')
  const source = await examSource(user.id, params.id, await readJson(req, 2048))
  const limited = await consumeRateLimit(
    'learning-ai:' + config.source + ':' + user.id,
    config.source === 'user' ? 60 : 20,
    3600,
  )
  if (!limited.allowed) throw new ApiError(429, 'Too many AI requests.', 'RATE_LIMITED')
  const cards = await requestStudyCards({ ...source, config })
  return json({ cards, part: source.part, parts: source.parts })
})
