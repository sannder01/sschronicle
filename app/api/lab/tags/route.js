import { api, json } from '@/lib/api'
import { listPublishedTags } from '@/lib/experiments.js'
export const GET = api(async () => json(await listPublishedTags()), { auth: false, csrf: false })
