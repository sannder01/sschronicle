import { api, json, readJson } from '@/lib/api'
import { importFile, deleteAllImported } from '@/lib/calendar-feeds'
export const dynamic = 'force-dynamic'
/** One-off import of an uploaded .ics file: { ics: "<file text>" }. */
export const POST = api(async (req, ctx, { user }) =>
  json(await importFile(user.id, await readJson(req, 3 * 1024 * 1024))),
)
/** Deletes every task imported from LMS (links and files). XP already earned is kept. */
export const DELETE = api(async (_req, _ctx, { user }) => json(await deleteAllImported(user.id)))
