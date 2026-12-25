// A fresh nonce for every page: Next.js puts it on its own scripts, app/layout.js on the inline
// ones. The other headers are in next.config.js.
import { NextResponse } from 'next/server'
import { pagePolicy } from './lib/security-headers.js'

export function middleware(req) {
  const nonce = btoa(crypto.randomUUID())
  const policy = pagePolicy(nonce)
  const headers = new Headers(req.headers)
  headers.set('x-nonce', nonce)
  headers.set('Content-Security-Policy', policy)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set('Content-Security-Policy', policy)
  return response
}

// pages only: not the API, not built files, not files from public/ (they have an extension)
export const config = { matcher: ['/((?!api/|_next/|\\.well-known/|.*\\.[a-z0-9]+$).*)'] }
