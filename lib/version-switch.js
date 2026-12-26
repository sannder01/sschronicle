// Safe redirect validation for switching between the new Chronicle world and classic mode.
const SAFE_PATH = /^\/(?!\/)[^\r\n\\]*$/
const SAFE_HOST = /^(\[[0-9a-f:]+\]|[a-z0-9.-]+)(:\d+)?$/i

export function safeVersionTarget(rawFrom) {
  if (typeof rawFrom !== 'string') return '/app'
  if (!SAFE_PATH.test(rawFrom)) return '/app'
  if (rawFrom === '/api' || rawFrom.startsWith('/api/')) return '/app'
  return rawFrom
}

export function safeOrigin(req) {
  const url = new URL(req.url)
  const rawProto = (req.headers.get('x-forwarded-proto') || url.protocol).split(',')[0].trim().replace(':', '')
  const proto = rawProto === 'https' ? 'https' : 'http'
  const rawHost = (req.headers.get('x-forwarded-host') || req.headers.get('host') || url.host).split(',')[0].trim()
  const host = SAFE_HOST.test(rawHost) ? rawHost : url.host
  return { proto, origin: `${proto}://${host}` }
}
