import { Suspense } from 'react'
import Landing from '@/components/landing/Landing'
import { LoadingState } from '@/components/ui'

export const metadata = {
  title: { absolute: 'Chronicle - пространство для важного' },
  description:
    'Задачи, привычки, заметки, дневник, расписание, учёба и открытая лаборатория экспериментов.',
}

export default async function AuthPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <Landing />
    </Suspense>
  )
}
