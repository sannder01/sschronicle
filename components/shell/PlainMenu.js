'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import Icon from '../Icon'
import { SITES } from '../sites'
import './plain-menu.css'

/**
 * Every space as a plain dropdown list: the plain style's stand-in for the bubble menu,
 * without GSAP or any animation, so the header costs almost nothing to load.
 */
export default function PlainMenu({ current, openEvent, t }) {
  const [open, setOpen] = useState(false),
    root = useRef(null),
    pathname = usePathname()

  useEffect(() => setOpen(false), [pathname])

  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener(openEvent, show)
    return () => window.removeEventListener(openEvent, show)
  }, [openEvent])

  useEffect(() => {
    if (!open) return
    const onDown = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    const onKey = (event) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="plain-menu site-bubbles" ref={root}>
      <button
        type="button"
        className="plain-menu-toggle"
        aria-expanded={open}
        aria-label={t('Все разделы', 'All spaces')}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="apps" size={18} />
      </button>
      {open && (
        <nav className="plain-menu-list" aria-label={t('Все разделы', 'All spaces')}>
          {SITES.map((site) => (
            <Link
              key={site.key}
              href={site.href}
              prefetch={false}
              aria-current={site.key === current ? 'page' : undefined}
            >
              <Icon name={site.icon} size={16} />
              {t(...site.name)}
            </Link>
          ))}
        </nav>
      )}
    </div>
  )
}
