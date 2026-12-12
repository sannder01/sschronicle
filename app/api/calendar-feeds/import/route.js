import { api, json, readJson } from '@/lib/api'
import { importFile } from '@/lib/calendar-feeds'
export const dynamic = 'force-dynamic'
/** One-off import of an uploaded .ics file: { ics: "<file text>" }. */
export const POST = api(async (req, ctx, { user }) =>
  json(await importFile(user.id, await readJson(req, 3 * 1024 * 1024))),
)
