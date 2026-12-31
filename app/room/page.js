// The page has no header of the site: the room takes the whole window.
import { getServerSession } from 'next-auth'
import { notFound, redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { profileFor } from '@/lib/profile'
import { roomOf } from '@/lib/room'
import RoomPage from '@/components/room/RoomPage'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Комната', robots: { index: false } }

export default async function Page() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect('/auth')
  const room = await roomOf(session.user.id)
  if (!room) notFound()
  const { settings } = await profileFor(session.user.id)
  return (
    <RoomPage
      room={room}
      user={{ id: session.user.id, name: session.user.name }}
      language={settings.language}
      timezone={settings.timezone}
      motion={settings.animations}
    />
  )
}
