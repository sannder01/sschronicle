import { metadata, siteUrl } from '@/lib/oauth'
import { reply, preflight } from '@/lib/oauth-http'
export const dynamic = 'force-dynamic'
export const GET = (req) =>
  reply(metadata(siteUrl(req)), 200, { 'Cache-Control': 'public, max-age=3600' })
export const OPTIONS = preflight
