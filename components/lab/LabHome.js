'use client'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/client'
import { useApp } from '../AppContext'
import { Button, EmptyState, ErrorState, Input, LoadingState } from '../ui'
import Icon from '../Icon'
import { useIndicator } from '../motion'
import { labFlask } from '../matter/numbers'
import { Stage, useMatterData } from '../matter/store'
import { ExperimentCard } from './shared'
import './lab.css'

const FILTERS = [
  ['all', 'Все', 'All'],
  ['published', 'Опубликованные', 'Published'],
  ['draft', 'Черновики', 'Drafts'],
]

/** "Experiments", the private side: everything you wrote, drafts included. */
export default function LabHome() {
  const { t, language, notify } = useApp(),
    router = useRouter(),
    params = useSearchParams(),
    status = FILTERS.some(([key]) => key === params.get('status')) ? params.get('status') : 'all',
    tag = params.get('tag') || '',
    [query, setQuery] = useState(''),
    [items, setItems] = useState(null),
    [error, setError] = useState(null),
    [creating, setCreating] = useState(false),
    segmented = useRef(null)
  useIndicator(segmented, '.selected', [status, items === null])

  const load = () => {
    setError(null)
    api('/api/experiments')
      .then(setItems)
      .catch((cause) => setError(cause))
  }
  useEffect(load, [])

  const setParam = (key, value) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    const search = next.toString()
    router.replace(`/app/lab${search ? `?${search}` : ''}`, { scroll: false })
  }

  const counts = useMemo(
    () => ({
      all: items?.length ?? 0,
      published: items?.filter((item) => item.status === 'published').length ?? 0,
      draft: items?.filter((item) => item.status === 'draft').length ?? 0,
    }),
    [items],
  )
  const tags = useMemo(() => {
    const seen = new Map()
    for (const item of items || [])
      for (const name of item.tags) seen.set(name, (seen.get(name) || 0) + 1)
    return [...seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 14)
  }, [items])
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (items || []).filter(
      (item) =>
        (status === 'all' || item.status === status) &&
        (!tag || item.tags.includes(tag)) &&
        (!needle ||
          [item.title, item.summary, item.excerpt, ...item.tags].some((text) =>
            String(text || '')
              .toLowerCase()
              .includes(needle),
          )),
    )
  }, [items, status, tag, query])

  useMatterData('lab', items && labFlask(counts.published, counts.draft))

  async function create() {
    setCreating(true)
    try {
      const item = await api('/api/experiments', { method: 'POST', body: {} })
      router.push(`/app/lab/${item.id}/edit`)
    } catch {
      notify(t('Не удалось создать эксперимент', 'Could not create an experiment'), 'error')
      setCreating(false)
    }
  }

  return (
    <div className="lab lab-home">
      <Stage className="lab-stage" />
      <header className="page-header lab-hero">
        <div>
          <p className="eyebrow">{t('Лаборатория', 'The lab')}</p>
          <h1>{t('Эксперименты', 'Experiments')}</h1>
          <p className="page-subtitle">
            {t('Что проверили, как и что вышло', 'What you tested, how and what happened')}
          </p>
        </div>
        <Button variant="primary" onClick={create} disabled={creating}>
          <Icon name="plus" />
          {creating ? t('Создаём…', 'Creating…') : t('Новый эксперимент', 'New experiment')}
        </Button>
      </header>

      <div className="lab-toolbar">
        <div
          className="segmented has-indicator"
          ref={segmented}
          role="tablist"
          aria-label={t('Фильтр', 'Filter')}
        >
          {FILTERS.map(([key, ru, en]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={status === key}
              className={status === key ? 'selected' : ''}
              onClick={() => setParam('status', key === 'all' ? '' : key)}
            >
              {t(ru, en)} <span className="lab-count">{counts[key]}</span>
            </button>
          ))}
        </div>
        <label className="lab-search">
          <Icon name="search" size={17} />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('Поиск по экспериментам', 'Search experiments')}
            aria-label={t('Поиск по экспериментам', 'Search experiments')}
          />
        </label>
      </div>

      {tags.length > 0 && (
        <div className="lab-tag-filter" aria-label={t('Теги', 'Tags')}>
          {tag && (
            <button type="button" className="lab-chip is-clear" onClick={() => setParam('tag', '')}>
              <Icon name="close" size={14} />
              {t('Все теги', 'All tags')}
            </button>
          )}
          {tags.map(([name, count]) => (
            <button
              key={name}
              type="button"
              className={`lab-chip ${tag === name ? 'selected' : ''}`}
              aria-pressed={tag === name}
              onClick={() => setParam('tag', tag === name ? '' : name)}
            >
              #{name} <span className="lab-count">{count}</span>
            </button>
          ))}
        </div>
      )}

      {error ? (
        <ErrorState error={error} onRetry={load} t={t} />
      ) : items === null ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon="lab"
          title={t('Здесь будут ваши эксперименты', 'Your experiments will live here')}
          description={t(
            'Опишите, что хотите проверить, а опубликуете, когда будет что рассказать',
            'Describe what you want to test and publish once there is something to tell',
          )}
        >
          <Button variant="primary" onClick={create} disabled={creating}>
            <Icon name="plus" />
            {t('Первый эксперимент', 'First experiment')}
          </Button>
        </EmptyState>
      ) : visible.length === 0 ? (
        <p className="lab-nothing">{t('Ничего не нашлось', 'Nothing found')}</p>
      ) : (
        <div className="lab-feed">
          {visible.map((item) => (
            <ExperimentCard
              key={item.id}
              item={item}
              href={`/app/lab/${item.id}`}
              t={t}
              language={language}
              showStatus
            />
          ))}
        </div>
      )}

      <aside className="lab-public-note">
        <Icon name="globe" size={18} />
        <p>
          {t(
            'Опубликованные эксперименты видны всем в ',
            'Published experiments are visible to everyone in the ',
          )}
          <Link href="/lab">{t('публичной ленте', 'public feed')}</Link>
          {t(', снять с публикации можно в любой момент', ', and you can unpublish at any time')}
        </p>
      </aside>
    </div>
  )
}
