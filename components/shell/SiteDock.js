'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../Icon'
import { SITE_BY_KEY, MOBILE_KEYS } from '../sites'
import { useApp } from '../AppContext'
import { hubBadges, useHub } from './useHub'

export const OPEN_ALL_SPACES = 'chronicle:open-all-spaces'
const ALL = 'all'
const RADIUS = 124
const GAP = 54 // centre to centre of two neighbours on the arc, so they never overlap
const FROM = 180 // degrees: straight left of the button…
const TO = 270 // …round to straight up
const HIT = 30 // how close a finger has to be to an item while sliding
const DRAG = 8 // movement that turns a press into a slide

/**
 * Moving between spaces: a floating button in the corner that fans its items out along a
 * quarter circle with a springy, staggered fly-out (after Seyedi's floating circular menu).
 * The favourites are there, and "All" opens the bubble menu with every space. Hold the
 * button and slide to an item to open it on release; a tap opens the fan for tapping.
 */
export default function SiteDock({ current, t }) {
  const router = useRouter(),
    { hub } = useHub(),
    badges = hubBadges(hub),
    [open, setOpen] = useState(false),
    [hot, setHot] = useState(null),
    button = useRef(null),
    menu = useRef(null),
    press = useRef(null)

  const { settings } = useApp() || {}
  const quick = settings?.quick_spaces
  const items = useMemo(() => {
    const chosen = (Array.isArray(quick) ? quick : MOBILE_KEYS).filter((key) => SITE_BY_KEY[key])
    const keys = [...(chosen.length ? chosen : MOBILE_KEYS), ALL]
    const span = ((TO - FROM) * Math.PI) / 180 / Math.max(1, keys.length - 1)
    const radius = Math.max(RADIUS, Math.ceil(GAP / (2 * Math.sin(span / 2))))
    return keys.map((key, i) => {
      const deg = FROM + ((TO - FROM) * i) / Math.max(1, keys.length - 1)
      const rad = (deg * Math.PI) / 180
      return {
        key,
        x: Math.round(Math.cos(rad) * radius),
        y: Math.round(Math.sin(rad) * radius),
      }
    })
  }, [quick])
  const here = SITE_BY_KEY[current]
  const anyBadge = Object.values(badges).some(Boolean)

  const close = useCallback((refocus = false) => {
    setOpen(false)
    setHot(null)
    press.current = null
    if (refocus) button.current?.focus()
  }, [])

  const pick = useCallback(
    (key) => {
      close()
      if (key === ALL) window.dispatchEvent(new Event(OPEN_ALL_SPACES))
      else if (key !== current) router.push(SITE_BY_KEY[key].href)
    },
    [close, current, router],
  )

  useEffect(() => close(), [current, close])

  // closed items stay out of the tab order and away from screen readers
  useEffect(() => {
    const node = menu.current
    if (!node) return
    if (open) node.removeAttribute('inert')
    else node.setAttribute('inert', '')
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (event) => event.key === 'Escape' && close(true)
    const onDown = (event) => {
      if (!button.current?.contains(event.target) && !menu.current?.contains(event.target)) close()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open, close])

  const nearest = (event, { cx, cy, scale }) => {
    let best = null,
      bestDistance = HIT
    for (const item of items) {
      const distance = Math.hypot(
        event.clientX - (cx + item.x * scale),
        event.clientY - (cy + item.y * scale),
      )
      if (distance < bestDistance) {
        best = item.key
        bestDistance = distance
      }
    }
    return best
  }

  const onPointerDown = (event) => {
    if (event.button !== 0) return
    const box = button.current.getBoundingClientRect()
    press.current = {
      cx: box.left + box.width / 2,
      cy: box.top + box.height / 2,
      scale: box.width / button.current.offsetWidth || 1, // less on the monitor of the 3D room
      x: event.clientX,
      y: event.clientY,
      wasOpen: open,
      dragging: false,
    }
    button.current.setPointerCapture(event.pointerId)
    setOpen(true)
  }
  const onPointerMove = (event) => {
    const state = press.current
    if (!state) return
    if (!state.dragging && Math.hypot(event.clientX - state.x, event.clientY - state.y) > DRAG)
      state.dragging = true
    if (state.dragging) setHot(nearest(event, state))
  }
  const onPointerUp = (event) => {
    const state = press.current
    if (!state) return
    press.current = null
    setHot(null)
    if (state.dragging) {
      const target = nearest(event, state)
      if (target) pick(target)
      else close()
    } else if (state.wasOpen) close()
  }
  // a keyboard press arrives as a click with no pointer before it
  const onClick = (event) => {
    if (event.detail !== 0) return
    if (open) close(true)
    else {
      setOpen(true)
      requestAnimationFrame(() => menu.current?.querySelector('a, button')?.focus())
    }
  }

  return (
    <nav
      className={`site-fab${open ? ' is-open' : ''}`}
      style={{ '--n': items.length - 1 }}
      aria-label={t('Нижняя навигация', 'Bottom navigation')}
    >
      <div ref={menu} className="site-fab-items" id="site-fab-items">
        {items.map(({ key, x, y }, index) => {
          const all = key === ALL,
            site = all ? null : SITE_BY_KEY[key],
            label = all ? t('Все разделы', 'All spaces') : t(...site.name),
            active = !all && current === key,
            style = { '--x': `${x}px`, '--y': `${y}px`, '--i': index }
          const inner = (
            <>
              <Icon name={all ? 'apps' : site.icon} size={20} />
              {!all && badges[key] && <span className="site-fab-badge">{badges[key]}</span>}
              <span className="site-fab-label" aria-hidden="true">
                {label}
              </span>
            </>
          )
          const className = `site-fab-item${active ? ' active' : ''}${hot === key ? ' hot' : ''}`
          return all ? (
            <button
              key={key}
              type="button"
              data-key={key}
              className={className}
              aria-label={label}
              style={style}
              onClick={() => pick(ALL)}
            >
              {inner}
            </button>
          ) : (
            <Link
              key={key}
              href={site.href}
              data-key={key}
              className={className}
              aria-current={active ? 'page' : undefined}
              aria-label={label}
              style={style}
              onClick={() => close()}
            >
              {inner}
            </Link>
          )
        })}
      </div>
      <button
        ref={button}
        type="button"
        className="site-fab-button"
        aria-label={t('Разделы', 'Spaces')}
        aria-expanded={open}
        aria-controls="site-fab-items"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => close()}
        onClick={onClick}
        onContextMenu={(event) => event.preventDefault()}
      >
        <span className="site-fab-icon site-fab-icon--here">
          <Icon name={here?.icon || 'apps'} size={22} />
        </span>
        <span className="site-fab-icon site-fab-icon--close">
          <Icon name="plus" size={24} />
        </span>
        {anyBadge && !open && <span className="site-fab-dot" aria-hidden="true" />}
      </button>
    </nav>
  )
}
