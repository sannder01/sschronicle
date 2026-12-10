import { Suspense } from 'react'
import LabHome from '@/components/lab/LabHome'
import { LoadingState } from '@/components/ui'
export const metadata = { title: 'Эксперименты' }
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <LabHome />
    </Suspense>
  )
}
