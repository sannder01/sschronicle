'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import AppIcon from './AppIcon'
import { SITES } from '../sites'
import { motionReduced } from '../motion'
import './vivid-menu.css'

// how long the sheet takes to lift away (matches vm-lift in vivid-menu.css)
const CLOSE_MS = 600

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
                </div>
              </div>
              <nav className="vm-nav" aria-label={label}>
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
