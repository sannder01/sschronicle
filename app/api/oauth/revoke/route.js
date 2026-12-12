// RFC 7009: an app signs out. Always 200, even for unknown tokens.
import { revokeToken } from '@/lib/oauth'
import { reply, preflight, readParams, oauthError } from '@/lib/oauth-http'
export const dynamic = 'force-dynamic'
export async function POST(req) {
  try {
    await revokeToken((await readParams(req)).token)
    return reply({})
  } catch (error) {
    return oauthError(error)
  }
}
export const OPTIONS = preflight
