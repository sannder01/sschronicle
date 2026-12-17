'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../Icon'
import { SITE_BY_KEY, MOBILE_KEYS } from '../sites'
import { hubBadges, useHub } from './useHub'

// The favourites sit on the inner ring, the rest follow in the old dock order
const OUTER_ORDER = [
  'schedule',
  'habits',
  'challenges',
  'calendar',
  'diary',
  'learning',
  'board',
  'progress',
  'profile',
]
// Each ring keeps about 56px between neighbours, so 46px circles never touch
const RINGS = [
  { radius: 88, count: 3 },
  { radius: 148, count: 4 },
  { radius: 208, count: 6 },
]
const FROM = (185 / 180) * Math.PI
const SPAN = (80 / 180) * Math.PI
const HIT = 34 // how close a finger has to be to an item while dragging
const DRAG = 8 // movement that turns a press into a drag

/** Spreads the items over a quarter circle that opens up and to the left of the button. */
function layout(keys) {
  const items = []
  let next = 0
  RINGS.forEach(({ radius, count }, ring) => {
    for (let i = 0; i < count && next < keys.length; i++, next++) {
      const angle = FROM + SPAN * (count > 1 ? i / (count - 1) : 0.5)
      items.push({
        key: keys[next],
        ring,
        x: Math.round(Math.cos(angle) * radius),
        y: Math.round(Math.sin(angle) * radius),
      })
    }
  })
  return items
}

/**
 * Moving between spaces: one round button in the bottom-right corner. Holding it opens a
 * quarter circle of spaces; slide to one and let go to open it. A tap opens the same
 * circle for tapping, and Escape or a tap outside closes it.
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

  const items = useMemo(
    () => layout([...MOBILE_KEYS, ...OUTER_ORDER.filter((key) => !MOBILE_KEYS.includes(key))]),
    [],
  )
  const anyBadge = items.some(({ key }) => badges[key])
  const here = SITE_BY_KEY[current]

  const close = useCallback((refocus = false) => {
    setOpen(false)
    setHot(null)
    press.current = null
    if (refocus) button.current?.focus()
  }, [])

  useEffect(() => close(), [current, close])

  // closed links stay out of the tab order and away from screen readers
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

  const nearest = (event, { cx, cy }) => {
    let best = null,
      bestDistance = HIT
    for (const item of items) {
      const distance = Math.hypot(event.clientX - (cx + item.x), event.clientY - (cy + item.y))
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
    if (state.dragging) {
      const target = nearest(event, state)
      if (target) {
        if (target !== current) router.push(SITE_BY_KEY[target].href)
        close()
      } else close()
    } else if (state.wasOpen) close()
    setHot(null)
  }
  // a keyboard press arrives as a click with no pointer before it
  const onClick = (event) => {
    if (event.detail !== 0) return
    if (open) close(true)
    else {
      setOpen(true)
      requestAnimationFrame(() => menu.current?.querySelector('a')?.focus())
    }
  }

  return (
    <nav
      className={`site-orbit${open ? ' is-open' : ''}`}
      aria-label={t('Нижняя навигация', 'Bottom navigation')}
    >
      <div className="site-orbit-veil" aria-hidden="true" />
      <div className="site-orbit-disc" aria-hidden="true" />
      <div ref={menu} className="site-orbit-menu" id="site-orbit-menu">
        {items.map(({ key, x, y, ring }, index) => {
          const site = SITE_BY_KEY[key],
            label = t(...site.name),
            active = current === key
          return (
            <Link
              key={key}
              href={site.href}
              data-key={key}
              className={`site-orbit-item${active ? ' active' : ''}${hot === key ? ' hot' : ''}`}
              aria-current={active ? 'page' : undefined}
              aria-label={label}
              style={{ '--x': `${x}px`, '--y': `${y}px`, '--delay': `${ring * 45 + index * 12}ms` }}
              onClick={() => close()}
            >
              <Icon name={site.icon} size={20} />
              {badges[key] && <span className="site-orbit-badge">{badges[key]}</span>}
              <span className="site-orbit-label" aria-hidden="true">
                {label}
              </span>
            </Link>
          )
        })}
      </div>
      <button
        ref={button}
        type="button"
        className="site-orbit-button"
        aria-label={t('Разделы', 'Spaces')}
        aria-expanded={open}
        aria-controls="site-orbit-menu"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => close()}
        onClick={onClick}
        onContextMenu={(event) => event.preventDefault()}
      >
        <span className="site-orbit-glyph site-orbit-glyph--here">
          <Icon name={here?.icon || 'apps'} size={22} />
        </span>
        <span className="site-orbit-glyph site-orbit-glyph--close">
          <Icon name="close" size={22} />
        </span>
        {anyBadge && !open && <span className="site-orbit-dot" aria-hidden="true" />}
      </button>
    </nav>
  )
}
