// Small HTTP helpers shared by the OAuth and MCP routes: open CORS (Bearer tokens, never
// cookies), no caching, form or JSON bodies.
import { OAuthError } from './oauth.js'

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
  'Access-Control-Max-Age': '86400',
}

export function reply(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...CORS, ...headers },
  })
}
export const preflight = () => new Response(null, { status: 204, headers: CORS })

/** Reads a small JSON or form body as a plain object. */
export async function readParams(req, maxBytes = 20000) {
  const raw = await req.text()
  if (raw.length > maxBytes) throw new OAuthError('invalid_request', 'Request is too large', 413)
  const type = req.headers.get('content-type') || ''
  if (type.includes('application/json')) {
    try {
      const body = JSON.parse(raw)
      if (body && typeof body === 'object' && !Array.isArray(body)) return body
    } catch {}
    throw new OAuthError('invalid_request', 'Invalid JSON')
  }
  return Object.fromEntries(new URLSearchParams(raw))
}

export function oauthError(error) {
  if (error instanceof OAuthError)
    return reply({ error: error.error, error_description: error.message }, error.status)
  console.error('[OAuth]', error?.code || error?.name)
  return reply({ error: 'server_error' }, 500)
}
