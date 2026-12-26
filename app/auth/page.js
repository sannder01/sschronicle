import { Suspense } from 'react'
import LandingPage from '@/components/landing/LandingPage'
import MatterLanding from '@/components/landing/MatterLanding'
import PublicPaint from '@/components/matter/PublicPaint'
import { styleOf } from '@/components/styles'
import { LoadingState } from '@/components/ui'
import { deviceStyle } from '@/lib/device-style'

export const metadata = {
  title: { absolute: 'Chronicle — пространство для важного' },
  description:
    'Задачи, привычки, заметки, дневник, расписание, учёба и открытая лаборатория экспериментов. Каждый раздел — отдельный сайт со своей целью.',
}

export default async function AuthPage() {
  // a device that went back to an older look keeps it here too
  const matter = styleOf(await deviceStyle()) === 'matter'
  return (
    <Suspense fallback={<LoadingState />}>
      {matter ? (
        <PublicPaint section="home">
          <MatterLanding />
        </PublicPaint>
      ) : (
        <LandingPage />
      )}
    </Suspense>
  )
}
