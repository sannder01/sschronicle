'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import AppIcon from './AppIcon'
import Icon from '../Icon'
import { SITES } from '../sites'
import { motionReduced } from '../motion'
import { openSearch } from '../search'
import { useHub } from './useHub'
import './vivid-menu.css'

// how long the sheet takes to lift away (matches vm-lift in vivid-menu.css)
const CLOSE_MS = 600

/** The small number by a space's name: what is waiting there today */
function counts(hub) {
  if (!hub) return {}
  const left = (done, total) => Math.max(0, (total ?? 0) - (done ?? 0))
  return {
    tasks: (hub.tasks?.due_today ?? 0) + (hub.tasks?.overdue ?? 0),
    habits: left(hub.habits?.done_today, hub.habits?.scheduled_today),
    schedule: left(hub.schedule?.today_done, hub.schedule?.today_total),
    challenges: hub.challenges?.active ?? 0,
    notes: hub.notes?.count ?? 0,
    lab: hub.experiments?.drafts ?? 0,
  }
}

/** A ring for today's habits */
function MiniRing({ value, total }) {
  const r = 26,
    length = 2 * Math.PI * r,
    share = total > 0 ? Math.min(1, value / total) : 0
  return (
    <svg className="vm-ring" viewBox="0 0 64 64" width="64" height="64">
      <circle cx="32" cy="32" r={r} />
      <circle cx="32" cy="32" r={r} strokeDasharray={`${length * share} ${length}`} />
    </svg>
  )
}

/** What is live in the space under the pointer: the next tasks, the next class, today's habits */
function Live({ space, hub, t }) {
  if (!hub) return null
  switch (space) {
    case 'tasks': {
      const next = hub.tasks?.next || []
      if (!next.length)
        return <p className="vm-live">{t('На сегодня дел нет', 'Nothing due today')}</p>
      return (
        <ul className="vm-live vm-live--list">
          {next.slice(0, 3).map((task) => (
            <li key={task.id} className={task.overdue ? 'is-late' : undefined}>
              {task.title}
            </li>
          ))}
        </ul>
      )
    }
    case 'schedule': {
      const next = hub.schedule?.next
      return (
        <p className="vm-live">
          {next ? (
            <>
              {t('Дальше', 'Next')} «{next.title}» <b>{next.start_time}</b>
            </>
          ) : (
            t('Сегодня пар больше нет', 'No more classes today')
          )}
        </p>
      )
    }
    case 'habits': {
      const done = hub.habits?.done_today ?? 0,
        total = hub.habits?.scheduled_today ?? 0
      return (
        <div className="vm-live vm-live--ring">
          <MiniRing value={done} total={total} />
          <span>
            <b>
              {done} {t('из', 'of')} {total}
            </b>{' '}
            {t('сегодня', 'today')}
          </span>
        </div>
      )
    }
    case 'notes':
      return hub.notes?.last?.title ? (
        <p className="vm-live">
          {t('Последняя', 'Latest')} «{hub.notes.last.title}»
        </p>
      ) : null
    case 'lab':
      return hub.experiments?.last?.title ? (
        <p className="vm-live">
          {t('Последний', 'Latest')} «{hub.experiments.last.title}»
        </p>
      ) : null
    case 'diary':
      return (
        <p className="vm-live">
          {hub.diary?.today_written
            ? t('Сегодня уже написано', 'Written today')
            : t('Сегодня ещё пусто', 'Nothing yet today')}
        </p>
      )
    case 'learning':
      return hub.learning?.topics ? (
        <p className="vm-live">
          <b>
            {hub.learning.mastered} {t('из', 'of')} {hub.learning.topics}
          </b>{' '}
          {t('тем освоено', 'topics mastered')}
        </p>
      ) : null
    case 'challenges':
      return hub.challenges?.active ? (
        <p className="vm-live">
          <b>{hub.challenges.active}</b> {t('в процессе', 'in progress')}
        </p>
      ) : null
    default:
      return null
  }
}

/**
 * Every space, the vivid way: a full-screen sheet drops in with a curved edge, the names
 * are huge and their letters roll over into the space's own colour, and the space under
 * the pointer is previewed on the left. Loaded only in the vivid style, without GSAP:
 * CSS does all the motion, so Chronicle's "animations off" simply shows it at rest.
 */
export default function VividMenu({ current, openEvent, t }) {
  const [phase, setPhase] = useState('closed'),
    [hot, setHot] = useState(current),
    [shell, setShell] = useState(null),
    toggle = useRef(null),
    timer = useRef(0),
    pathname = usePathname(),
    { hub } = useHub(),
    badges = counts(hub),
    open = phase === 'open',
    site = SITES.find((item) => item.key === hot) || SITES[0],
    index = SITES.indexOf(site)

  const show = useCallback(() => {
    clearTimeout(timer.current)
    setShell(toggle.current?.closest('.app-shell') || document.body)
    setHot(current)
    setPhase('open')
  }, [current])

  const hide = useCallback(() => {
    clearTimeout(timer.current)
    setPhase((value) => (value === 'closed' ? value : 'closing'))
    if (motionReduced()) setPhase('closed')
    else timer.current = setTimeout(() => setPhase('closed'), CLOSE_MS)
  }, [])

  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => hide(), [pathname, hide])

  useEffect(() => {
    window.addEventListener(openEvent, show)
    return () => window.removeEventListener(openEvent, show)
  }, [openEvent, show])

  // the page underneath stays still (its scrollbar's room is kept, so nothing jumps),
  // the header stays on top as the way out, and other floating controls step aside
  useEffect(() => {
    if (phase === 'closed') return
    const body = document.body,
      gap = window.innerWidth - document.documentElement.clientWidth
    body.dataset.bubbleMenu = 'open'
    if (gap > 0) body.style.paddingRight = `${gap}px`
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      hide()
      toggle.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      delete body.dataset.bubbleMenu
      body.style.paddingRight = ''
    }
  }, [phase, hide])

  const label = t('Все разделы', 'All spaces')

  return (
    <>
      <div className="vivid-menu site-bubbles">
        <button
          ref={toggle}
          type="button"
          className="vm-toggle"
          aria-label={label}
          aria-expanded={open}
          onClick={() => (open ? hide() : show())}
        >
          <span />
          <span />
        </button>
      </div>
      {phase !== 'closed' &&
        shell &&
        createPortal(
          <div
            className="vm-overlay"
            data-phase={phase}
            onClick={(event) => event.target === event.currentTarget && hide()}
          >
            <div
              className="vm-stage"
              onClick={(event) => event.target === event.currentTarget && hide()}
            >
              <div className="vm-preview" data-site={site.key} aria-hidden="true">
                <div className="vm-card" key={site.key}>
                  <span className="vm-count">
                    <b>{String(index + 1).padStart(2, '0')}</b> /{' '}
                    {String(SITES.length).padStart(2, '0')}
                  </span>
                  <AppIcon site={site} size={84} />
                  <p className="vm-name">{t(...site.name)}</p>
                  <p className="vm-tagline">{t(...site.tagline)}</p>
                  <p className="vm-about">{t(...site.about)}</p>
                  <Live space={site.key} hub={hub} t={t} />
                </div>
              </div>
              <nav className="vm-nav" aria-label={label}>
                <button
                  type="button"
                  className="vm-search"
                  onClick={() => {
                    hide()
                    openSearch()
                  }}
                >
                  <Icon name="search" size={16} />
                  {t('Поиск', 'Search')}
                  <kbd>Ctrl K</kbd>
                </button>
                <ul className="vm-list" aria-label={label}>
                  {SITES.map((item, i) => {
                    const name = t(...item.name)
                    return (
                      <li key={item.key} style={{ '--i': i }}>
                        <Link
                          href={item.href}
                          data-site={item.key}
                          className="vm-link"
                          aria-current={item.key === current ? 'page' : undefined}
                          onPointerEnter={() => setHot(item.key)}
                          onFocus={() => setHot(item.key)}
                          onClick={hide}
                        >
                          <span className="vm-num" aria-hidden="true">
                            {String(i + 1).padStart(2, '0')}
                          </span>
                          <span className="vm-word" aria-hidden="true">
                            {[...name].map((char, k) => (
                              <span key={k} className="vm-char" style={{ '--k': k }}>
                                {char}
                              </span>
                            ))}
                          </span>
                          {badges[item.key] > 0 && (
                            <sup className="vm-badge" aria-hidden="true">
                              {badges[item.key] > 99 ? '99+' : badges[item.key]}
                            </sup>
                          )}
                          <span className="sr-only">{name}</span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </nav>
            </div>
          </div>,
          shell,
        )}
    </>
  )
}
