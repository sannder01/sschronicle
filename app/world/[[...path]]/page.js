import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { profileFor } from '@/lib/profile'
import World from '@/world/ui/World'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: { default: 'Chronicle', template: '%s · Chronicle' },
}
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#0b0908',
}

export default async function WorldAppPage({ params, searchParams }) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect('/auth')
  const profile = await profileFor(session.user.id)
  const { path = [] } = await params
  const query = new URLSearchParams(await searchParams).toString()
  const basePath = path.length ? `/app/${path.join('/')}` : '/app'
  const first = query ? `${basePath}?${query}` : basePath
  return <World base="" first={first} user={session.user} profile={profile} />
}
