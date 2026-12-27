// Switch between the new Chronicle world and the classic version. Choice is stored in a cookie.
import { NextResponse } from 'next/server'
import { safeOrigin, safeVersionTarget, WORLD_OPEN } from '@/lib/version-switch'

export const dynamic = 'force-dynamic'
const COOKIE = 'chronicle-version'
const YEAR = 365 * 24 * 3600

export function GET(req) {
  const url = new URL(req.url)
  const to = url.searchParams.get('to') === 'classic' ? 'classic' : 'world'
  const target = safeVersionTarget(url.searchParams.get('from') || '')
  const { proto, origin } = safeOrigin(req)
  // an old link or tab asks for the world while it is closed
  if (to === 'world' && !WORLD_OPEN) return NextResponse.redirect(`${origin}/world-soon`, 307)
  const res = NextResponse.redirect(`${origin}${target}`, 307)
  res.cookies.set(COOKIE, to, {
    maxAge: YEAR,
    path: '/',
    sameSite: 'lax',
    httpOnly: true,
    secure: proto === 'https',
  })
  return res
}
