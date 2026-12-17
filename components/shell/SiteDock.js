'use client'
import Link from 'next/link'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Dialog } from '../ui'
import Icon from '../Icon'
import { SITES, SITE_BY_KEY, MOBILE_KEYS } from '../sites'
import { hubBadges, useHub } from './useHub'

const DOCK_ORDER = [
  'home',
  null,
  'tasks',
  'habits',
  'challenges',
  'schedule',
  'calendar',
  null,
  'notes',
  'diary',
  'lab',
  'learning',
  'board',
  null,
  'progress',
  'profile',
]
const ALL = 'all'
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * Puts one accent dot under the active item and slides it there when the page changes.
 * The first placement skips the transition so the dot never flies in from the left edge.
 */
function useSlidingDot(activeKey) {
  const bar = useRef(null)
  const [dot, setDot] = useState({ x: 0, visible: false, ready: false })

  const place = useCallback(() => {
    const host = bar.current
    const target = host?.querySelector(`[data-key="${activeKey}"]`)
    if (!host || !target || !target.offsetWidth) {
      setDot((d) => ({ ...d, visible: false }))
      return
    }
    const x = target.offsetLeft + target.offsetWidth / 2
    setDot((d) => ({ x, visible: true, ready: d.visible }))
  }, [activeKey])

  useIsoLayoutEffect(place, [place])
  useEffect(() => {
    const host = bar.current
    if (!host || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(place)
    observer.observe(host)
    return () => observer.disconnect()
  }, [place])

  const style = { '--dot-x': `${dot.x}px` }
  const className = `site-bar-dot${dot.visible ? ' is-visible' : ''}${dot.ready ? ' is-ready' : ''}`
  return { bar, dot: <span className={className} style={style} aria-hidden="true" /> }
}

function Badge({ value }) {
  return value ? <span className="site-bar-badge">{value}</span> : null
}

/**
 * Moving between sites: one quiet bar of line icons. A mouse gets every space with a
 * label on hover; touch screens get four favourites and an "All" sheet.
 */
export default function SiteDock({ current, workspace, t }) {
  const [launcher, setLauncher] = useState(false),
    { hub } = useHub(),
    badges = hubBadges(hub),
    mobileActive = MOBILE_KEYS.includes(current) ? current : ALL,
    desk = useSlidingDot(current),
    phone = useSlidingDot(mobileActive)

  useEffect(() => {
    setLauncher(false)
  }, [current])

  return (
    <>
      <div className={`site-bar-host${workspace ? ' is-autohide' : ''}`}>
        <nav ref={desk.bar} className="site-bar site-bar--desk" aria-label={t('Разделы', 'Spaces')}>
          {DOCK_ORDER.map((key, index) => {
            if (!key)
              return <span key={`gap-${index}`} className="site-bar-gap" aria-hidden="true" />
            const site = SITE_BY_KEY[key],
              active = current === key,
              label = t(...site.name)
            return (
              <Link
                key={key}
                data-key={key}
                href={site.href}
                className={`site-bar-item${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
                aria-label={label}
                data-label={label}
              >
                <Icon name={site.icon} size={20} />
                <Badge value={badges[key]} />
              </Link>
            )
          })}
          {desk.dot}
        </nav>
      </div>

      <nav
        ref={phone.bar}
        className="site-bar site-bar--phone mobile-nav"
        aria-label={t('Нижняя навигация', 'Bottom navigation')}
      >
        {MOBILE_KEYS.map((key) => {
          const site = SITE_BY_KEY[key],
            active = current === key
          return (
            <Link
              key={key}
              data-key={key}
              href={site.href}
              className={`site-bar-item${active ? ' active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <span className="site-bar-icon">
                <Icon name={site.icon} size={22} />
                <Badge value={badges[key]} />
              </span>
              <span className="site-bar-label">{t(...site.name)}</span>
            </Link>
          )
        })}
        <button
          type="button"
          data-key={ALL}
          className={`site-bar-item${mobileActive === ALL ? ' active' : ''}`}
          onClick={() => setLauncher(true)}
          aria-expanded={launcher}
        >
          <span className="site-bar-icon">
            <Icon name="apps" size={22} />
          </span>
          <span className="site-bar-label">{t('Все', 'All')}</span>
        </button>
        {phone.dot}
      </nav>

      <Dialog
        open={launcher}
        title={t('Все разделы', 'All spaces')}
        onClose={() => setLauncher(false)}
        className="launcher-dialog"
      >
        <nav className="launcher-grid" aria-label={t('Все разделы', 'All spaces')}>
          {SITES.map((site) => (
            <Link
              key={site.key}
              href={site.href}
              className={`launcher-item ${current === site.key ? 'active' : ''}`}
              aria-current={current === site.key ? 'page' : undefined}
              onClick={() => setLauncher(false)}
            >
              <span className="launcher-icon">
                <Icon name={site.icon} size={24} />
                {badges[site.key] && <span className="site-badge">{badges[site.key]}</span>}
              </span>
              <span className="launcher-name">{t(...site.name)}</span>
            </Link>
          ))}
        </nav>
      </Dialog>
    </>
  )
}
