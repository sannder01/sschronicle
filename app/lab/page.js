import Link from 'next/link'
import { listPublishedExperiments, listPublishedTags } from '@/lib/experiments'
import { ExperimentCard, ruT } from '@/components/lab/shared'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Эксперименты — открытая лента',
  description: 'Открытые записи о том, что люди проверили сами: гипотеза, ход, код и результат.',
}

const text = (value, max) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null

export default async function PublicLabPage({ searchParams }) {
  const params = await searchParams,
    tag = text(params.tag, 40),
    q = text(params.q, 120),
    cursor = text(params.cursor, 200)
  let feed = { items: [], next_cursor: null },
    tags = [],
    failed = false
  try {
    ;[feed, tags] = await Promise.all([
      listPublishedExperiments({ tag, q, cursor, limit: 20 }),
      listPublishedTags(24),
    ])
  } catch {
    failed = true
  }
  const query = (extra) =>
    `/lab?${new URLSearchParams({ ...(tag ? { tag } : {}), ...(q ? { q } : {}), ...extra })}`
  const tagHref = (name) => `/lab?tag=${encodeURIComponent(name)}`

  return (
    <div className="lab lab-public-feed">
      <header className="page-header lab-hero">
        <div>
          <p className="eyebrow">Открытая лаборатория</p>
          <h1>{tag ? `#${tag}` : 'Эксперименты'}</h1>
          <p className="page-subtitle">
            Записи о том, что люди проверили сами: гипотеза, ход, код и результат. Без лишнего —
            только сами эксперименты.
          </p>
        </div>
      </header>

      <form className="lab-public-search" action="/lab" role="search">
        {tag && <input type="hidden" name="tag" value={tag} />}
        <input
          className="input"
          type="search"
          name="q"
          defaultValue={q || ''}
          placeholder="Поиск по экспериментам"
          aria-label="Поиск по экспериментам"
        />
        <button className="button button-secondary" type="submit">
          Найти
        </button>
        {(tag || q) && (
          <Link className="button button-ghost" href="/lab">
            Сбросить
          </Link>
        )}
      </form>

      <div className="lab-public-layout">
        <section className="lab-feed" aria-label="Лента экспериментов">
          {failed ? (
            <p className="lab-nothing">Лента сейчас недоступна. Обновите страницу чуть позже.</p>
          ) : feed.items.length === 0 ? (
            <p className="lab-nothing">
              {q || tag
                ? 'Ничего не нашлось.'
                : 'Пока здесь пусто. Первый эксперимент может быть вашим.'}
            </p>
          ) : (
            feed.items.map((item) => (
              <ExperimentCard
                key={item.slug}
                item={item}
                href={`/lab/${item.slug}`}
                t={ruT}
                tagHref={tagHref}
              />
            ))
          )}
          {(feed.next_cursor || cursor) && (
            <nav className="lab-pager" aria-label="Страницы ленты">
              {cursor && (
                <Link className="button button-ghost" href={query({})}>
                  ← В начало
                </Link>
              )}
              {feed.next_cursor && (
                <Link
                  className="button button-secondary"
                  href={query({ cursor: feed.next_cursor })}
                >
                  Дальше →
                </Link>
              )}
            </nav>
          )}
        </section>
        <aside className="lab-side">
          <section className="lab-side-card">
            <h2>Теги</h2>
            {tags.length ? (
              <ul className="lab-tags lab-tags-cloud">
                {tags.map((entry) => (
                  <li key={entry.tag}>
                    <Link
                      href={tagHref(entry.tag)}
                      aria-current={entry.tag === tag ? 'page' : undefined}
                    >
                      #{entry.tag} <span className="lab-count">{entry.count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Появятся вместе с экспериментами.</p>
            )}
          </section>
          <section className="lab-side-card">
            <h2>Свой эксперимент</h2>
            <p className="muted">
              Пишите в Chronicle: черновик видите только вы, публикуете, когда будет что рассказать.
            </p>
            <Link className="button button-primary" href="/app/lab">
              Написать
            </Link>
          </section>
        </aside>
      </div>
    </div>
  )
}
