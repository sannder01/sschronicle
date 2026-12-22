import ExamPage from '@/components/learning/exams/ExamPage'
export const metadata = { title: 'Экзамен' }
export default async function Page({ params }) {
  const { id } = await params
  return <ExamPage key={id} id={Number(id)} />
}
