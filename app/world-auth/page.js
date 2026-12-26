import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import Gate from '@/world/rooms/gate/Gate'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: { absolute: 'Chronicle - мир, в котором живёшь' },
  description: 'Личный планировщик, внутри которого живёшь: задачи, привычки, дневник, расписание, заметки и лаборатория.',
}
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0b0908',
}

const NEXT_OK = /^\/oauth\/authorize\?[^\\]*$/

export default async function WorldAuthPage({ searchParams }) {
  const params = await searchParams
  const next = typeof params?.next === 'string' ? params.next : ''
  const safeNext = NEXT_OK.test(next) ? next : '/app'
  const session = await getServerSession(authOptions).catch(() => null)
  if (session?.user?.id) redirect(safeNext)
  const error = typeof params?.error === 'string' ? params.error : ''
  return <Gate next={safeNext} error={error} />
}
