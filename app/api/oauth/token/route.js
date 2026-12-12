import { exchangeToken } from '@/lib/oauth'
import { reply, preflight, readParams, oauthError } from '@/lib/oauth-http'
export const dynamic = 'force-dynamic'
export async function POST(req) {
  try {
    return reply(await exchangeToken(await readParams(req)))
  } catch (error) {
    return oauthError(error)
  }
}
export const OPTIONS = preflight
