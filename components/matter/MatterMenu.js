'use client'
import Link from 'next/link'
import { useEffect } from 'react'
import Icon from '../Icon'
import { openSearch } from '../search'
import { useHub } from '../shell/useHub'
import { SITES } from '../sites'
import MatterOver from './MatterOver'
import { headFor } from './store'

/** What waits in a space today, as a small number by its name. */
function counts(hub) {
  if (!hub) return {}
  const left = (done, total) => Math.max(0, (total ?? 0) - (done ?? 0))
  return {
    tasks: hub.tasks?.today_open,
    habits: left(hub.habits?.done_today, hub.habits?.scheduled_today),
    schedule: left(hub.schedule?.today_done, hub.schedule?.today_total),
    challenges: hub.challenges?.active,
    lab: hub.experiments?.drafts,
  }
}

/** Every space by name. The one under the pointer is tried on: the matter turns into it. */
export default function MatterMenu({ current, onClose, t }) {
  const { hub } = useHub(),
    waiting = counts(hub)
  useEffect(() => () => headFor(null), [])
  return (
    <MatterOver name="menu" label={t('Все разделы', 'All spaces')} onClose={onClose}>
      <header className="matter-over-head">
        <button
          type="button"
          className="matter-tool"
          onClick={() => {
            onClose()
            openSearch()
          }}
        >
          <Icon name="search" size={19} />
          <span>{t('Поиск', 'Search')}</span>
        </button>
        <button type="button" className="matter-tool" onClick={onClose}>
          <Icon name="close" size={19} />
          <span>{t('Закрыть', 'Close')}</span>
        </button>
      </header>
      <ul className="matter-spaces" aria-label={t('Все разделы', 'All spaces')}>
        {SITES.map((site) => (
          <li key={site.key}>
            <Link
              href={site.href}
              data-autofocus={site.key === current || undefined}
              aria-current={site.key === current ? 'page' : undefined}
              onPointerEnter={(event) => event.pointerType === 'mouse' && headFor(site.key)}
              onFocus={() => headFor(site.key)}
              onClick={() => site.key === current && onClose()}
            >
              <span className="matter-spaces-name">{t(...site.name)}</span>
              {waiting[site.key] > 0 && (
                <span className="matter-spaces-count">{waiting[site.key]}</span>
              )}
              <small>{t(...site.tagline)}</small>
            </Link>
          </li>
        ))}
      </ul>
    </MatterOver>
  )
}
