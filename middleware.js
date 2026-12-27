// A fresh nonce for every page: Next.js puts it on its own scripts, app/layout.js on the inline
// ones. The other headers are in next.config.js.
// Also sends to the new Chronicle world or away from it, see lib/version-switch.js.
import { NextResponse } from 'next/server'
import { pagePolicy } from './lib/security-headers.js'
import { versionTarget } from './lib/version-switch.js'

export function middleware(req) {
  const nonce = btoa(crypto.randomUUID())
  const policy = pagePolicy(nonce)
  const headers = new Headers(req.headers)
  headers.set('x-nonce', nonce)
  headers.set('Content-Security-Policy', policy)

  const rewriteTo = versionTarget(req.nextUrl.pathname, req.cookies.get('chronicle-version')?.value)

  let response
  if (rewriteTo) {
    const dest = req.nextUrl.clone()
    dest.pathname = rewriteTo
    response = NextResponse.rewrite(dest, { request: { headers } })
  } else {
    response = NextResponse.next({ request: { headers } })
  }
  response.headers.set('Content-Security-Policy', policy)
  // the files of the world are kept by browsers for a day, this answer must not be
  if (rewriteTo === '/world-soon') response.headers.set('Cache-Control', 'no-store')
  return response
}

// pages only: not the API, not built files, not files from public/ (they have an extension)
export const config = { matcher: ['/((?!api/|_next/|\\.well-known/|.*\\.[a-z0-9]+$).*)'] }
