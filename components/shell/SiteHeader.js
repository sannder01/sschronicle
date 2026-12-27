'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import AppIcon from './AppIcon'
import Avatar from './Avatar'
import Icon from '../Icon'
import PlainMenu from './PlainMenu'
import FocusButton from '../focus/FocusTimer'
import { useApp } from '../AppContext'
import { SITES } from '../sites'
import { OPEN_ALL_SPACES } from './SiteDock'
import { WORLD_OPEN } from '@/lib/version-switch'

// each style loads only its own menu: GSAP comes only with the bubble menu (soft, terminal),
// the vivid sheet is pure CSS, and the plain style's PlainMenu is the lightest of all
// `loading` keeps the wait inside the header: without it the whole page hides for that moment
const loading = () => null
const BubbleMenu = dynamic(() => import('../vendor/react-bits/BubbleMenu'), { loading })
const VividMenu = dynamic(() => import('./VividMenu'), { loading })

// a small alternating tilt keeps the pills playful without turning them into a mess
const TILT = [-4, 3, -2, 4, -3, 2]

// A site's own sections, shown in its header (only sites that have more than one page).
const SITE_LINKS = {
  lab: [
    { href: '/app/lab', label: ['Мои эксперименты', 'My experiments'], exact: true },
    { href: '/lab', label: ['Публичная лента', 'Public feed'], external: true },
  ],
}

/**
 * Every site has its own header: the site's icon, name and purpose on the left,
 * its own sections in the middle, the way home and your account on the right.
 * The bar is a translucent material; a soft edge appears only once content scrolls under it.
 */
export default function SiteHeader({ site, user, t }) {
  const pathname = usePathname(),
    [scrolled, setScrolled] = useState(false),
    links = SITE_LINKS[site.key] || [],
    { style } = useApp()
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 4)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])
  return (
    <header className={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="site-header-inner">
        <div className="site-identity">
          {site.key !== 'home' && (
            <>
              <Link
                className="site-home"
                href="/app"
                aria-label={t('Главная Chronicle', 'Chronicle home')}
              >
                <span className="brand-mark">C</span>
              </Link>
              <span className="site-divider" aria-hidden="true" />
            </>
          )}
          <Link className="site-brand" href={site.href}>
            <AppIcon site={site} size={30} />
            <span className="site-brand-text">
              <strong>{site.key === 'home' ? 'Chronicle' : t(...site.name)}</strong>
              <small>{t(...site.tagline)}</small>
            </span>
          </Link>
        </div>
        {links.length > 0 && (
          <nav className="site-links" aria-label={t('Разделы сайта', 'Site sections')}>
            {links.map((link) => {
              const active = link.exact ? pathname === link.href : pathname.startsWith(link.href)
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={active ? 'active' : ''}
                  aria-current={active ? 'page' : undefined}
                >
                  {t(...link.label)}
                </Link>
              )
            })}
          </nav>
        )}
        {WORLD_OPEN && (
          <a
            className="button button-ghost"
            href={`/api/version?to=world&from=${encodeURIComponent(pathname || '/app')}`}
          >
            {t('Новый мир', 'New world')}
          </a>
        )}
        <FocusButton />
        {style === 'plain' ? (
          <PlainMenu current={site.key} openEvent={OPEN_ALL_SPACES} t={t} />
        ) : style === 'vivid' ? (
          <VividMenu current={site.key} openEvent={OPEN_ALL_SPACES} t={t} />
        ) : (
          <BubbleMenu
            className="site-bubbles"
            openEvent={OPEN_ALL_SPACES}
            menuAriaLabel={t('Все разделы', 'All spaces')}
            listAriaLabel={t('Все разделы', 'All spaces')}
            menuBg="var(--surface)"
            menuContentColor="var(--text)"
            hoverBg="var(--accent)"
            hoverColor="var(--on-accent)"
            items={SITES.map((item, index) => ({
              href: item.href,
              label: t(...item.name),
              icon: <Icon name={item.icon} size={22} />,
              active: item.key === site.key,
              rotation: TILT[index % TILT.length],
            }))}
          />
        )}
        <Link
          className="site-account"
          href="/app/profile"
          aria-label={t('Личный кабинет', 'Profile')}
          aria-current={pathname.startsWith('/app/profile') ? 'page' : undefined}
        >
          <Avatar user={user} />
        </Link>
      </div>
    </header>
  )
}
