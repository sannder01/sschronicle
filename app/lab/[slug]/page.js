import Link from 'next/link'
import { cache } from 'react'
import { notFound } from 'next/navigation'
import { getPublishedExperiment } from '@/lib/experiments'
import { ArticleView, ruT } from '@/components/lab/shared'
import Icon from '@/components/Icon'

export const dynamic = 'force-dynamic'

// metadata and the page share one database read per request
const load = cache((slug) => getPublishedExperiment(slug))

export async function generateMetadata({ params }) {
  const { slug } = await params
  const item = await load(slug).catch(() => null)
  if (!item) return { title: 'Эксперимент не найден', robots: { index: false } }
  const description = (item.summary || item.excerpt || '').slice(0, 200)
  return {
    title: item.title,
    description,
    openGraph: {
      type: 'article',
      title: item.title,
      description,
      publishedTime: new Date(item.published_at).toISOString(),
      tags: item.tags,
    },
  }
}

export default async function PublicExperimentPage({ params }) {
  const { slug } = await params
  const item = await load(slug)
  if (!item) notFound()
  return (
    <div className="lab lab-reading">
      <Link className="lab-back" href="/lab">
        <Icon name="back" size={16} />
        Все эксперименты
      </Link>
      <ArticleView item={item} t={ruT} tagHref={(tag) => `/lab?tag=${encodeURIComponent(tag)}`} />
      <footer className="lab-article-foot">
        <p>Опубликовано в открытой лаборатории Chronicle.</p>
        <Link className="button button-secondary" href="/lab">
          Ещё эксперименты
        </Link>
      </footer>
    </div>
  )
}
