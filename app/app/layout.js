import { getServerSession } from 'next-auth'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { AppProvider } from '@/components/AppContext'
import AppShell from '@/components/AppShell'
import { TasksProvider } from '@/components/tasks/TasksContext'
import { FocusProvider } from '@/components/focus/FocusTimer'
import { profileFor } from '@/lib/profile'
import { withDeviceStyle } from '@/lib/device-style'
import { styleOf, PC_ONLY, TOUCH_QUERY } from '@/components/styles'
import { rootLookScript } from '@/components/matter/looks'
export const dynamic = 'force-dynamic'
export default async function PrivateLayout({ children }) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect('/auth')
  const initialProfile = await withDeviceStyle(await profileFor(session.user.id))
  // paint the chosen interface style before React loads, so it never flashes the default one
  const style = styleOf(initialProfile?.settings?.style)
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <AppProvider initialUser={session.user} initialProfile={initialProfile}>
      <script
        nonce={nonce}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: `var s=${JSON.stringify(style)};if(${JSON.stringify(PC_ONLY)}.includes(s)&&matchMedia(${JSON.stringify(TOUCH_QUERY)}).matches)s='soft';document.documentElement.dataset.style=s;${style === 'matter' ? rootLookScript() : ''}`,
        }}
      />
      <TasksProvider>
        <FocusProvider>
          <AppShell>{children}</AppShell>
        </FocusProvider>
      </TasksProvider>
    </AppProvider>
  )
}
