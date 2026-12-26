'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useApp } from '../AppContext'
import Icon from '../Icon'
import Avatar from '../shell/Avatar'
import FocusButton from '../focus/FocusTimer'
import { openSearch } from '../search'
import { MOBILE_KEYS, SITE_BY_KEY } from '../sites'
import { OPEN_ALL_SPACES } from '../shell/SiteDock'

const MatterMenu = dynamic(() => import('./MatterMenu'), { ssr: false })
const QuickCreate = dynamic(() => import('./QuickCreate'), { ssr: false })

export const OPEN_CREATE = 'chronicle:open-create'

// A space with more than one page shows them under its name
const SECTION_LINKS = {
  lab: [
    { href: '/app/lab', label: ['Мои эксперименты', 'My experiments'] },
    { href: '/lab', label: ['Публичная лента', 'Public feed'] },
  ],
}

/** The four spaces the person keeps closest, from Profile. */
export function useMainSpaces() {
  const { settings } = useApp(),
    chosen = (Array.isArray(settings.quick_spaces) ? settings.quick_spaces : MOBILE_KEYS).filter(
      (key) => SITE_BY_KEY[key],
    )
  return [...new Set([...chosen, ...MOBILE_KEYS])].slice(0, 4).map((key) => SITE_BY_KEY[key])
}

/**
 * Where you are, four main spaces and "All"; search, "+" and the timer are always at hand.
 * On a phone the spaces and "+" move down to the thumb (.matter-bar).
 */
export default function MatterHeader({ site, user, t }) {
  const pathname = usePathname(),
    main = useMainSpaces(),
    elsewhere = !main.some((item) => item.key === site.key),
    [menu, setMenu] = useState(false),
    [create, setCreate] = useState(false),
    [scrolled, setScrolled] = useState(false)

  useEffect(() => setMenu(false), [pathname])
  useEffect(() => {
    const onScroll = () => setScrolled(scrollY > 8),
      openMenu = () => setMenu(true),
      openCreate = () => setCreate(true)
    onScroll()
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener(OPEN_ALL_SPACES, openMenu)
    addEventListener(OPEN_CREATE, openCreate)
    return () => {
      removeEventListener('scroll', onScroll)
      removeEventListener(OPEN_ALL_SPACES, openMenu)
      removeEventListener(OPEN_CREATE, openCreate)
    }
  }, [])

  const spaces = main.map((item) => (
    <Link
      key={item.key}
      href={item.href}
      aria-current={item.key === site.key ? 'page' : undefined}
      className="matter-space"
    >
      <Icon name={item.icon} size={20} />
      <span>{t(...item.name)}</span>
    </Link>
  ))
  const all = (
    <button
      type="button"
      className="matter-space matter-all"
      aria-label={t('Все разделы', 'All spaces')}
      aria-haspopup="dialog"
      aria-expanded={menu}
      data-here={elsewhere || undefined}
      onClick={() => setMenu(!menu)}
    >
      <Icon name="apps" size={20} />
      <span>{elsewhere ? t(...site.name) : t('Все', 'All')}</span>
    </button>
  )

  return (
    <>
      <header className={`site-header matter-header ${scrolled ? 'is-scrolled' : ''}`}>
        <Link
          className="matter-brand"
          href="/app"
          aria-label={t('Chronicle, главная', 'Chronicle, home')}
        >
          <span className="matter-mark" aria-hidden="true" />
          <span>Chronicle</span>
        </Link>
        <nav className="matter-nav" aria-label={t('Главные разделы', 'Main spaces')}>
          {spaces}
          {all}
        </nav>
        {SECTION_LINKS[site.key] && (
          <nav className="site-links" aria-label={t('Разделы сайта', 'Site sections')}>
            {SECTION_LINKS[site.key].map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={pathname === link.href ? 'active' : ''}
                aria-current={pathname === link.href ? 'page' : undefined}
              >
                {t(...link.label)}
              </Link>
            ))}
          </nav>
        )}
        <div className="matter-tools">
          <button
            type="button"
            className="matter-tool"
            onClick={openSearch}
            aria-label={t('Поиск', 'Search')}
            aria-keyshortcuts="Control+K"
          >
            <Icon name="search" size={19} />
            <span>{t('Поиск', 'Search')}</span>
          </button>
          <button
            type="button"
            className="matter-tool matter-plus"
            aria-label={t('Новое', 'New')}
            onClick={() => setCreate(true)}
          >
            <Icon name="plus" size={20} />
            <span>{t('Новое', 'New')}</span>
          </button>
          <FocusButton />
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
      <button
        type="button"
        className="matter-thumb"
        aria-label={t('Новое', 'New')}
        onClick={() => setCreate(true)}
      >
        <Icon name="plus" size={26} />
      </button>
      <nav className="matter-bar" aria-label={t('Нижняя навигация', 'Bottom navigation')}>
        {spaces}
        {all}
      </nav>
      {menu && <MatterMenu current={site.key} onClose={() => setMenu(false)} t={t} />}
      {create && <QuickCreate onClose={() => setCreate(false)} />}
    </>
  )
}
