import ExperimentEditor from '@/components/lab/ExperimentEditor'
export const metadata = { title: 'Редактор эксперимента' }
export default async function Page({ params }) {
  const { id } = await params
  return <ExperimentEditor key={id} id={id} />
}
