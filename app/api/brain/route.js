import { api, json } from '@/lib/api'
import { getBrain } from '@/lib/brain/server'

export const dynamic = 'force-dynamic'

export const GET = api(async (_req, _context, { user }) => json(await getBrain(user.id)))
