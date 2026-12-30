import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { profileFor } from '@/lib/profile'
import RoomUpload from '@/components/room/RoomUpload'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Загрузить комнату', robots: { index: false } }

export default async function Page() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect('/auth')
  const { settings } = await profileFor(session.user.id)
  return <RoomUpload language={settings.language} />
}
