import { Suspense } from 'react'
import LandingPage from '@/components/landing/LandingPage'
import { LoadingState } from '@/components/ui'

export const metadata = {
  title: { absolute: 'Chronicle — пространство для важного' },
  description:
    'Задачи, привычки, заметки, дневник, расписание, учёба и открытая лаборатория экспериментов. Каждый раздел — отдельный сайт со своей целью.',
}

export default function AuthPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <LandingPage />
    </Suspense>
  )
}
