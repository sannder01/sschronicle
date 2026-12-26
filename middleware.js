// A fresh nonce for every page: Next.js puts it on its own scripts, app/layout.js on the inline
// ones. The other headers are in next.config.js.
// Also routes to the new Chronicle world by default unless the user switched to classic mode.
import { NextResponse } from 'next/server'
import { pagePolicy } from './lib/security-headers.js'

function worldTarget(pathname) {
  if (pathname === '/app') return '/world'
  if (pathname.startsWith('/app/')) return `/world/${pathname.slice(5)}`
  if (pathname === '/auth') return '/world-auth'
  if (pathname === '/lab') return '/world-lab'
  if (pathname.startsWith('/lab/')) return `/world-lab/${pathname.slice(5)}`
  if (pathname === '/oauth/authorize') return '/world-oauth/authorize'
  return null
}

export function middleware(req) {
  const nonce = btoa(crypto.randomUUID())
  const policy = pagePolicy(nonce)
  const headers = new Headers(req.headers)
  headers.set('x-nonce', nonce)
  headers.set('Content-Security-Policy', policy)

  const classic = req.cookies.get('chronicle-version')?.value === 'classic'
  const rewriteTo = !classic ? worldTarget(req.nextUrl.pathname) : null

  let response
  if (rewriteTo) {
    const dest = req.nextUrl.clone()
    dest.pathname = rewriteTo
    response = NextResponse.rewrite(dest, { request: { headers } })
  } else {
    response = NextResponse.next({ request: { headers } })
  }
  response.headers.set('Content-Security-Policy', policy)
  return response
}

// pages only: not the API, not built files, not files from public/ (they have an extension)
export const config = { matcher: ['/((?!api/|_next/|\\.well-known/|.*\\.[a-z0-9]+$).*)'] }
