import ExperimentView from '@/components/lab/ExperimentView'
export const metadata = { title: 'Эксперимент' }
export default async function Page({ params }) {
  const { id } = await params
  return <ExperimentView key={id} id={id} />
}
