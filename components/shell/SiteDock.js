'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import Dock from '../vendor/react-bits/Dock'
import { Dialog } from '../ui'
import Icon from '../Icon'
import AppIcon from './AppIcon'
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
const POINTER_DESKTOP = '(min-width: 901px) and (hover: hover) and (pointer: fine)'

function useMedia(query) {
  const [matches, setMatches] = useState(false)
  useEffect(() => {
    const media = matchMedia(query),
      update = () => setMatches(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return matches
}

/**
 * Moving between sites. A mouse gets the magnifying Dock (React Bits); touch screens get
 * a bar with four favourites and an "All" sheet laid out like a home screen.
 */
export default function SiteDock({ current, workspace, t, theme }) {
  const router = useRouter(),
    desktop = useMedia(POINTER_DESKTOP),
    [launcher, setLauncher] = useState(false),
    { hub } = useHub(),
    badges = hubBadges(hub)

  useEffect(() => {
    setLauncher(false)
  }, [current])

  const items = useMemo(
    () =>
      DOCK_ORDER.map((key) => {
        if (!key) return { separator: true }
        const site = SITE_BY_KEY[key]
        return {
          label: t(...site.name),
          icon: <Icon name={site.icon} size={24} />,
          className: `site-tile site-tile--${key}`,
          active: current === key,
          badge: badges[key],
          href: site.href,
          onClick: () => router.push(site.href),
        }
      }),
    [current, t, router, badges.tasks, badges.habits], // eslint-disable-line react-hooks/exhaustive-deps
  )

  return (
    <>
      {desktop && (
        <nav className="site-dock-host" aria-label={t('Разделы', 'Spaces')}>
          <Dock
            items={items}
            theme={theme === 'dark' ? 'dark' : 'light'}
            autoHide={workspace}
            baseItemSize={46}
            magnification={70}
            distance={190}
            panelHeight={60}
            gap={8}
            roundness={0.46}
            accentColor="var(--accent)"
            className="site-dock"
          />
        </nav>
      )}
      <nav
        className="site-mobilebar mobile-nav"
        aria-label={t('Нижняя навигация', 'Bottom navigation')}
      >
        {MOBILE_KEYS.map((key) => {
          const site = SITE_BY_KEY[key],
            active = current === key
          return (
            <Link
              key={key}
              href={site.href}
              className={`site-mobilebar-link ${active ? 'active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <span className="site-mobilebar-icon">
                <AppIcon site={site} size={28} />
                {badges[key] && <span className="site-badge">{badges[key]}</span>}
              </span>
              <span>{t(...site.name)}</span>
            </Link>
          )
        })}
        <button
          type="button"
          className={`site-mobilebar-link ${MOBILE_KEYS.includes(current) ? '' : 'active'}`}
          onClick={() => setLauncher(true)}
          aria-expanded={launcher}
        >
          <span className="site-mobilebar-icon">
            <span
              className="app-icon app-icon--all"
              style={{ '--icon-size': '28px' }}
              aria-hidden="true"
            >
              <Icon name="apps" size={16} />
            </span>
          </span>
          <span>{t('Все', 'All')}</span>
        </button>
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
                <AppIcon site={site} size={56} />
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
