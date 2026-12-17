'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import Icon from '../Icon'
import { SITE_BY_KEY } from '../sites'
import { hubBadges, useHub } from './useHub'

const ORDER = [
  'home',
  'tasks',
  'habits',
  'challenges',
  'schedule',
  'calendar',
  'notes',
  'diary',
  'lab',
  'learning',
  'board',
  'progress',
  'profile',
]
const STEP = 360 / ORDER.length
const DRAG = 8 // movement that turns a press into a turn of the dial
const DEAD = 36 // the middle of the dial picks nothing

/** The item a pointer points at, measured as an angle around the dial's centre (0 = up). */
function indexAt(x, y, cx, cy) {
  if (Math.hypot(x - cx, y - cy) < DEAD) return null
  const deg = ((Math.atan2(x - cx, cy - y) * 180) / Math.PI + 360) % 360
  return Math.round(deg / STEP) % ORDER.length
}

/**
 * Moving between spaces: a round button in the corner opens a rotary dial, after the
 * "Radial Dial Control Menu" idea. The needle and the lit arc turn with an animated
 * CSS @property angle. Hold the button and slide: the dial follows the finger, letting go
 * opens that space. A tap opens the dial to turn by dragging, the wheel or the arrow keys;
 * the centre opens the chosen space, and any space can also be tapped directly.
 */
export default function SiteDock({ current, t }) {
  const router = useRouter(),
    { hub } = useHub(),
    badges = hubBadges(hub),
    [open, setOpen] = useState(false),
    [sel, setSel] = useState(Math.max(0, ORDER.indexOf(current))),
    [turn, setTurn] = useState(Math.max(0, ORDER.indexOf(current)) * STEP),
    [busy, setBusy] = useState(false),
    button = useRef(null),
    dial = useRef(null),
    knob = useRef(null),
    press = useRef(null)

  const here = SITE_BY_KEY[current]
  const chosen = SITE_BY_KEY[ORDER[sel]]

  // turn the shortest way round, so 350° → 10° goes forward instead of spinning back
  const select = useCallback((index) => {
    if (index == null) return
    setSel(index)
    setTurn((angle) => {
      const target = index * STEP
      const delta = ((((target - angle) % 360) + 540) % 360) - 180
      return angle + delta
    })
  }, [])

  const close = useCallback((refocus = false) => {
    setOpen(false)
    setBusy(false)
    press.current = null
    if (refocus) button.current?.focus()
  }, [])

  const go = useCallback(
    (index) => {
      const key = ORDER[index]
      if (key && key !== current) router.push(SITE_BY_KEY[key].href)
      close()
    },
    [current, router, close],
  )

  useEffect(() => {
    close()
    const index = ORDER.indexOf(current)
    if (index >= 0) {
      setSel(index)
      setTurn(index * STEP)
    }
  }, [current, close])

  // closed links stay out of the tab order and away from screen readers
  useEffect(() => {
    const node = dial.current
    if (!node) return
    if (open) node.removeAttribute('inert')
    else node.setAttribute('inert', '')
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (event) => {
      if (event.key === 'Escape') close(true)
      else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        event.preventDefault()
        select((sel + 1) % ORDER.length)
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        event.preventDefault()
        select((sel - 1 + ORDER.length) % ORDER.length)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, sel, select, close])

  const centre = () => {
    const box = dial.current.getBoundingClientRect()
    return { cx: box.left + box.width / 2, cy: box.top + box.height / 2 }
  }

  // ---- the corner button: press opens, slide turns, release opens the space
  const onButtonDown = (event) => {
    if (event.button !== 0) return
    press.current = { x: event.clientX, y: event.clientY, wasOpen: open, dragging: false }
    button.current.setPointerCapture(event.pointerId)
    setOpen(true)
  }
  const onButtonMove = (event) => {
    const state = press.current
    if (!state) return
    if (!state.dragging && Math.hypot(event.clientX - state.x, event.clientY - state.y) > DRAG) {
      state.dragging = true
      setBusy(true)
    }
    if (state.dragging) {
      const { cx, cy } = centre()
      select(indexAt(event.clientX, event.clientY, cx, cy))
    }
  }
  const onButtonUp = (event) => {
    const state = press.current
    if (!state) return
    press.current = null
    setBusy(false)
    if (state.dragging) {
      const { cx, cy } = centre()
      const index = indexAt(event.clientX, event.clientY, cx, cy)
      if (index == null) close()
      else go(index)
    } else if (state.wasOpen) close()
  }
  // a keyboard press arrives as a click with no pointer before it
  const onButtonClick = (event) => {
    if (event.detail !== 0) return
    if (open) close(true)
    else {
      setOpen(true)
      requestAnimationFrame(() => knob.current?.focus())
    }
  }

  // ---- the open dial: drag on its face to turn it
  const onFaceDown = (event) => {
    if (event.button !== 0 || event.target.closest('a')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    press.current = { face: true }
    setBusy(true)
    const { cx, cy } = centre()
    select(indexAt(event.clientX, event.clientY, cx, cy))
  }
  const onFaceMove = (event) => {
    if (!press.current?.face) return
    const { cx, cy } = centre()
    select(indexAt(event.clientX, event.clientY, cx, cy))
  }
  const onFaceUp = () => {
    if (!press.current?.face) return
    press.current = null
    setBusy(false)
  }
  const onWheel = (event) => {
    if (!open) return
    select((sel + (event.deltaY > 0 ? 1 : -1) + ORDER.length) % ORDER.length)
  }

  return (
    <nav
      className={`site-dial${open ? ' is-open' : ''}${busy ? ' is-busy' : ''}`}
      aria-label={t('Нижняя навигация', 'Bottom navigation')}
    >
      <div className="site-dial-veil" aria-hidden="true" onClick={() => close()} />
      <div
        ref={dial}
        className="site-dial-face"
        id="site-dial"
        style={{ '--dial-angle': `${turn}deg`, '--dial-step': `${STEP}deg` }}
        onPointerDown={onFaceDown}
        onPointerMove={onFaceMove}
        onPointerUp={onFaceUp}
        onPointerCancel={onFaceUp}
        onWheel={onWheel}
      >
        <span className="site-dial-ticks" aria-hidden="true" />
        <span className="site-dial-arc" aria-hidden="true" />
        <span className="site-dial-needle" aria-hidden="true" />
        {ORDER.map((key, index) => {
          const site = SITE_BY_KEY[key],
            label = t(...site.name),
            active = current === key
          return (
            <Link
              key={key}
              href={site.href}
              data-key={key}
              className={`site-dial-item${active ? ' active' : ''}${sel === index ? ' hot' : ''}`}
              aria-current={active ? 'page' : undefined}
              aria-label={label}
              style={{
                '--sx': Math.sin((index * STEP * Math.PI) / 180).toFixed(4),
                '--sy': (-Math.cos((index * STEP * Math.PI) / 180)).toFixed(4),
                '--i': index,
              }}
              onClick={() => close()}
              onFocus={() => select(index)}
            >
              <span className="site-dial-glyph">
                <Icon name={site.icon} size={19} />
              </span>
              {badges[key] && <span className="site-dial-badge">{badges[key]}</span>}
            </Link>
          )
        })}
        <Link
          ref={knob}
          href={chosen.href}
          className="site-dial-knob"
          aria-label={t(`Открыть: ${t(...chosen.name)}`, `Open ${t(...chosen.name)}`)}
          onClick={() => close()}
        >
          <Icon name={chosen.icon} size={24} />
          <span className="site-dial-name">{t(...chosen.name)}</span>
        </Link>
      </div>
      <button
        ref={button}
        type="button"
        className="site-dial-button"
        aria-label={t('Разделы', 'Spaces')}
        aria-expanded={open}
        aria-controls="site-dial"
        onPointerDown={onButtonDown}
        onPointerMove={onButtonMove}
        onPointerUp={onButtonUp}
        onPointerCancel={() => close()}
        onClick={onButtonClick}
        onContextMenu={(event) => event.preventDefault()}
      >
        <span className="site-dial-icon site-dial-icon--here">
          <Icon name={here?.icon || 'apps'} size={22} />
        </span>
        <span className="site-dial-icon site-dial-icon--close">
          <Icon name="close" size={22} />
        </span>
        {ORDER.some((key) => badges[key]) && !open && (
          <span className="site-dial-dot" aria-hidden="true" />
        )}
      </button>
    </nav>
  )
}
