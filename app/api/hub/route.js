import { api, json } from '@/lib/api'
import { hubSummary } from '@/lib/hub.js'

const SECTION_OF = {
  tasks: 'tasks',
  habits: 'habits',
  challenges: 'habits',
  schedule: 'schedule',
  learning: 'learning',
  reviews: 'learning',
  notes: 'notes',
  diary: 'diary',
  experiments: 'lab',
}

export const GET = api(async (_req, _ctx, { user, may }) => {
  const summary = await hubSummary(user.id)
  // an AI app gets only the sections it was let into
  return json(
    Object.fromEntries(
      Object.entries(summary).filter(
        ([key]) => key === 'today' || (SECTION_OF[key] ? may(SECTION_OF[key]) : false),
      ),
    ),
  )
})
