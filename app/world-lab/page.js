import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { listPublishedExperiments, listPublishedTags } from '@/lib/experiments'
import { PublicLabFeed } from '@/world/rooms/lab/PublicLab'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Эксперименты - открытая лаборатория',
  description: 'Открытые записи о том, что люди проверили сами и что из этого вышло',
}

const clean = (value, max) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null)

export default async function WorldPublicLabPage({ searchParams }) {
  const params = await searchParams
  const tag = clean(params?.tag, 40)
  const q = clean(params?.q, 120)
  const cursor = clean(params?.cursor, 200)
  const session = await getServerSession(authOptions).catch(() => null)
  let feed = { items: [] }
  let tags = []
  try {
    ;[feed, tags] = await Promise.all([
      listPublishedExperiments({ tag, q, cursor, limit: 20 }),
      listPublishedTags(24),
    ])
  } catch {
    feed = { items: [] }
  }
  return (
    <PublicLabFeed
      items={feed.items}
      nextCursor={feed.next_cursor || null}
      tags={tags}
      tag={tag}
      q={q}
      signedIn={!!session?.user?.id}
    />
  )
}
