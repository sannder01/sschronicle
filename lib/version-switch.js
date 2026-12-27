// Switching between the new Chronicle world and classic mode: who gets which, and safe redirects.

/**
 * The new world is put aside: everybody gets the classic site, addresses of the world say it is in development.
 * NEXT_PUBLIC_WORLD_OPEN=1 (at build time) opens it again as it was: work on it and its tests go that way.
 */
export const WORLD_OPEN = process.env.NEXT_PUBLIC_WORLD_OPEN === '1'

const WORLD_PAGES = /^\/(world|world-demo|world-auth|world-lab|world-oauth|matter-demo)(\/|$)/

function worldTarget(pathname) {
  if (pathname === '/app') return '/world'
  if (pathname.startsWith('/app/')) return `/world/${pathname.slice(5)}`
  if (pathname === '/auth') return '/world-auth'
  if (pathname === '/lab') return '/world-lab'
  if (pathname.startsWith('/lab/')) return `/world-lab/${pathname.slice(5)}`
  if (pathname === '/oauth/authorize') return '/world-oauth/authorize'
  return null
}

/** The page to show instead of the asked one, or null. choice: the cookie of the version switch. */
export function versionTarget(pathname, choice, open = WORLD_OPEN) {
  if (!open) return WORLD_PAGES.test(pathname) ? '/world-soon' : null
  return choice === 'classic' ? null : worldTarget(pathname)
}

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
