// RFC 9728: tells MCP clients which authorization server protects /api/mcp.
import { siteUrl } from '@/lib/oauth'
import { reply, preflight } from '@/lib/oauth-http'
export const dynamic = 'force-dynamic'
export const GET = (req) => {
  const site = siteUrl(req)
  return reply(
    {
      resource: site + '/api/mcp',
      authorization_servers: [site],
      scopes_supported: ['chronicle'],
      bearer_methods_supported: ['header'],
      resource_name: 'Chronicle',
    },
    200,
    { 'Cache-Control': 'public, max-age=3600' },
  )
}
export const OPTIONS = preflight
