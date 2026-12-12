// RFC 7591 dynamic client registration: AI apps register themselves before asking for access.
import { registerClient } from '@/lib/oauth'
import { consumeRateLimit } from '@/lib/rate-limit'
import { reply, preflight, readParams, oauthError } from '@/lib/oauth-http'
export const dynamic = 'force-dynamic'
export async function POST(req) {
  try {
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown'
    if (!(await consumeRateLimit('oauth-register:' + ip, 20, 3600)).allowed)
      return reply({ error: 'slow_down', error_description: 'Too many registrations' }, 429)
    return reply(await registerClient(await readParams(req)), 201)
  } catch (error) {
    return oauthError(error)
  }
}
export const OPTIONS = preflight
