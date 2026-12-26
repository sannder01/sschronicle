import { cache } from 'react'
import { notFound } from 'next/navigation'
import { getPublishedExperiment } from '@/lib/experiments'
import { PublicLabArticle } from '@/world/rooms/lab/PublicLab'

export const dynamic = 'force-dynamic'
const load = cache((slug) => getPublishedExperiment(slug))

export async function generateMetadata({ params }) {
  const { slug } = await params
  const item = await load(slug).catch(() => null)
  if (!item) return { title: 'Эксперимент не найден', robots: { index: false } }
  return {
    title: item.title,
    description: (item.summary || item.excerpt || '').slice(0, 200),
  }
}

export default async function WorldPublicExperimentPage({ params }) {
  const { slug } = await params
  const item = await load(slug)
  if (!item) notFound()
  return <PublicLabArticle item={item} />
}
