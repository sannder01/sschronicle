import DocEditor from '@/components/learning/docs/DocEditor'
export const metadata = { title: 'Документ' }
export default async function Page({ params }) {
  const { id } = await params
  return <DocEditor key={id} id={id} />
}
