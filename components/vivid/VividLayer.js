'use client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useApp } from '../AppContext'
import { motionReduced, useMotionOff } from '../motion'
import { REWARD_EVENT } from '../rewards'
import { onPage } from '../room/place'
import { siteForPath } from '../sites'
import Grainient from '../vendor/react-bits/Grainient'

// cards that follow the pointer with a light on the rim and a small 3D tilt
const TILT =
  '.habit-card, .challenge-card, .lab-card, .relic-card, .hub-card, .quest-card, .site-tile, .note-card, .lm-card, .style-card, .stat-card'
const SPOT = `.panel, .glass, ${TILT}`
const MAGNET = '.button, .icon-button, .site-fab-button, .site-account, .site-home'
// blocks that rise in as they scroll into view
const REVEAL = `.page-header, .panel, .empty-state, .task-row, .folder-row, ${TILT}`
// where the cursor ring grows, and where it steps aside for the text caret
const HOVERABLE = 'a, button, [role="button"], [role="tab"], label, summary, select, .task-row'
const TYPING = 'input, textarea, [contenteditable="true"], .tiptap'
// controls keep the plain ring; big links and drag surfaces get a word in a coloured disc
const UNLABELLED =
  'button, [role="button"], select, summary, label, input, textarea, [contenteditable="true"]'
// a card in a list opens into its own page: the card grows into that page's header
const MORPH_FROM = '.challenge-card, .lm-card, .lab-card'
const MORPH_TO = '#main :is(.page-header, .lab-article-head)'
// the page's big title, which folds into the header once it scrolls away
const PAGE_TITLE = '#main :is(.page-header h1, .lab-article-title)'

/** any CSS colour as [r, g, b], for the WebGL background */
function toRgb(color, fallback = [128, 128, 128]) {
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx || !color) return fallback
  ctx.fillStyle = '#808080'
  ctx.fillStyle = color.trim()
  const hex = ctx.fillStyle
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return fallback
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
}
const hex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

/** The hour where the user lives (their timezone setting), 0-23 */
function localHour(timezone) {
  try {
    const hour = new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: timezone || undefined,
    }).format(new Date())
    return Number(hour) % 24
  } catch {
    return new Date().getHours()
  }
}
/** Morning is warmer, the evening glows, the night goes deeper and darker */
function moodAt(hour) {
  if (hour >= 5 && hour < 11) return 'morning'
  if (hour >= 11 && hour < 17) return 'day'
  if (hour >= 17 && hour < 22) return 'evening'
  return 'night'
}
const WARM = [255, 168, 96],
  DUSK = [255, 92, 122],
  VIOLET = [134, 92, 246],
  DEEP = [22, 18, 58]

/** The space's colours as a dark-to-light ramp for the grainy background, tinted by the time of day */
function readRamp(dark, mood = 'day') {
  const shell = document.querySelector('.app-shell')
  if (!shell) return null
  const css = getComputedStyle(shell),
    bg = toRgb(css.getPropertyValue('--bg'), dark ? [10, 10, 12] : [246, 246, 248])
  let one = toRgb(css.getPropertyValue('--site-1'), [90, 200, 250]),
    two = toRgb(css.getPropertyValue('--site-2'), [175, 82, 222])
  if (mood === 'morning') {
    one = mix(one, WARM, 0.2)
    two = mix(two, WARM, 0.32)
  } else if (mood === 'evening') {
    one = mix(one, DUSK, 0.16)
    two = mix(two, VIOLET, 0.26)
  }
  const night = mood === 'night'
  if (dark)
    return [
      hex(mix(bg, [0, 0, 0], night ? 0.62 : 0.4)),
      hex(mix(two, bg, night ? 0.8 : 0.72)),
      hex(mix(two, bg, night ? 0.46 : 0.3)),
      hex(night ? mix(one, DEEP, 0.32) : one),
      hex(mix(one, [255, 255, 255], night ? 0.28 : 0.55)),
    ]
  return [
    hex(mix(bg, [255, 255, 255], night ? 0.25 : 0.6)),
    hex(mix(one, bg, night ? 0.6 : 0.7)),
    hex(mix(two, bg, night ? 0.36 : 0.45)),
    hex(mix(one, bg, 0.15)),
    hex(mix(two, bg, 0.2)),
  ]
}

/** Rim light, tilt and magnetic pull, from one listener for the whole page (mouse only) */
function usePointerEffects(enabled) {
  useEffect(() => {
    if (!enabled) return
    let spot = null,
      magnet = null,
      frame = 0,
      last = null
    const resetSpot = () => {
      if (!spot) return
      spot.classList.remove('vv-hot', 'vv-pos')
      spot.style.removeProperty('--vv-rx')
      spot.style.removeProperty('--vv-ry')
      spot = null
    }
    const resetMagnet = () => {
      if (!magnet) return
      magnet.style.removeProperty('--vv-mx')
      magnet.style.removeProperty('--vv-my')
      magnet = null
    }
    const update = () => {
      frame = 0
      const event = last
      if (!event) return
      const target = event.target instanceof Element ? event.target : null
      const card = target?.closest(SPOT) || null
      if (card !== spot) {
        resetSpot()
        spot = card
        if (card) {
          card.classList.add('vv-hot')
          // the rim light is an absolutely placed ring, so the card has to hold it
          if (getComputedStyle(card).position === 'static') card.classList.add('vv-pos')
        }
      }
      if (card) {
        const box = card.getBoundingClientRect(),
          x = event.clientX - box.left,
          y = event.clientY - box.top,
          [left, top] = onPage(box.left, box.top),
          [px, py] = onPage(event.clientX, event.clientY)
        card.style.setProperty('--vv-x', `${px - left}px`)
        card.style.setProperty('--vv-y', `${py - top}px`)
        if (card.matches(TILT) && box.width < 640 && box.height < 520) {
          card.style.setProperty('--vv-rx', `${((y / box.height - 0.5) * -6).toFixed(2)}deg`)
          card.style.setProperty('--vv-ry', `${((x / box.width - 0.5) * 6).toFixed(2)}deg`)
        }
      }
      const pull = target?.closest(MAGNET) || null
      if (pull !== magnet) resetMagnet()
      if (pull && !pull.disabled) {
        magnet = pull
        const box = pull.getBoundingClientRect()
        if (box.width < 360) {
          const dx = event.clientX - (box.left + box.width / 2),
            dy = event.clientY - (box.top + box.height / 2)
          pull.style.setProperty('--vv-mx', `${Math.max(-7, Math.min(7, dx * 0.25)).toFixed(1)}px`)
          pull.style.setProperty('--vv-my', `${Math.max(-5, Math.min(5, dy * 0.3)).toFixed(1)}px`)
        }
      }
    }
    const onMove = (event) => {
      if (event.pointerType && event.pointerType !== 'mouse') return
      last = event
      if (!frame) frame = requestAnimationFrame(update)
    }
    // a scroll slides the page under a still mouse and sends no pointermove: the card
    // that tilted lets go, and nothing tilts again until the mouse moves
    const onScroll = () => {
      if (!spot && !magnet && !frame) return
      cancelAnimationFrame(frame)
      frame = 0
      last = null
      resetSpot()
      resetMagnet()
    }
    const onLeave = () => {
      resetSpot()
      resetMagnet()
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('scroll', onScroll, { capture: true })
      document.documentElement.removeEventListener('pointerleave', onLeave)
      onLeave()
    }
  }, [enabled])
}

/** What the cursor says over this element: only what can be dragged says so; null for none */
function labelTarget(target) {
  if (!target || target.closest(UNLABELLED)) return null
  const own = target.closest('[data-cursor]')
  if (own) return own.dataset.cursor === 'none' ? null : own
  return target.closest('[draggable="true"]')
}

/**
 * A ring that eases after the mouse, grows over controls and hides over text fields.
 * Over what can be dragged it turns into a disc in the space's colour that says so.
 */
function useCursorRing(ref, labelRef, words, enabled, pathname) {
  useEffect(() => {
    const ring = ref.current,
      label = labelRef.current
    if (!enabled || !ring || !label) return
    let x = -100,
      y = -100,
      rx = -100,
      ry = -100,
      frame = 0,
      shown = false,
      labelled = null
    const tick = () => {
      const [px, py] = onPage(x, y)
      rx += (px - rx) * 0.2
      ry += (py - ry) * 0.2
      // position goes in translate, not transform: the hover scale must not scale the offset too
      ring.style.translate = label.style.translate = `${rx.toFixed(1)}px ${ry.toFixed(1)}px`
      frame = Math.abs(px - rx) + Math.abs(py - ry) > 0.2 ? requestAnimationFrame(tick) : 0
    }
    const setLabel = (element) => {
      if (element === labelled) return
      labelled = element
      if (element) {
        const kind = element.dataset.cursor || 'drag',
          color = getComputedStyle(element).getPropertyValue('--site-1').trim(),
          [r, g, b] = toRgb(color, [90, 90, 96])
        label.firstChild.textContent = words.current[kind] || words.current.drag
        label.style.setProperty('--label-bg', color || '#5a5a60')
        // dark words on a light colour, light words on a deep one
        label.dataset.ink = 0.2126 * r + 0.7152 * g + 0.0722 * b > 165 ? 'dark' : 'light'
      }
      label.toggleAttribute('data-show', !!element)
      ring.toggleAttribute('data-label', !!element)
    }
    // what is under the mouse sets the ring's look
    const aim = (found) => {
      const target = found instanceof Element ? found : null,
        typing = !!target?.closest(TYPING),
        hover = !typing && !!target?.closest(HOVERABLE)
      ring.toggleAttribute('data-typing', typing)
      ring.toggleAttribute('data-hover', hover)
      setLabel(typing ? null : labelTarget(target))
    }
    const onMove = (event) => {
      if (event.pointerType !== 'mouse') return
      x = event.clientX
      y = event.clientY
      if (!shown) {
        ;[rx, ry] = onPage(x, y)
        shown = true
        ring.dataset.on = ''
      }
      aim(event.target)
      if (!frame) frame = requestAnimationFrame(tick)
    }
    const onDown = () => {
      ring.setAttribute('data-down', '')
      label.setAttribute('data-down', '')
    }
    const onUp = () => {
      ring.removeAttribute('data-down')
      label.removeAttribute('data-down')
    }
    const onLeave = () => {
      shown = false
      delete ring.dataset.on
      setLabel(null)
    }
    // the page moved under a still mouse: look again at what is under it now
    const onScroll = () => shown && aim(document.elementFromPoint(x, y))
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('pointerup', onUp, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('scroll', onScroll, { capture: true })
      document.documentElement.removeEventListener('pointerleave', onLeave)
      setLabel(null)
    }
  }, [ref, labelRef, words, enabled, pathname])
}

/** Blocks wait hidden until they scroll into view, then rise in one after another */
function useReveal(enabled) {
  useEffect(() => {
    const main = document.getElementById('main')
    if (!enabled || !main) return
    const shell = main.closest('.app-shell')
    const seen = new WeakSet()
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        visible.forEach((entry, index) => {
          const el = entry.target
          observer.unobserve(el)
          el.style.setProperty('--vv-i', String(Math.min(index, 10)))
          el.classList.remove('vv-wait')
          el.classList.add('vv-in')
          const done = () => {
            el.classList.remove('vv-in')
            el.style.removeProperty('--vv-i')
          }
          el.addEventListener('animationend', done, { once: true })
          setTimeout(done, 1800)
        })
      },
      { rootMargin: '0px 0px -6% 0px' },
    )
    const scan = (root) => {
      if (shell?.dataset.workspace) return
      const nodes = root.matches?.(REVEAL) ? [root] : []
      root.querySelectorAll?.(REVEAL).forEach((node) => nodes.push(node))
      for (const node of nodes) {
        if (seen.has(node) || node.closest('.tiptap, .dialog, [data-vaul-drawer]')) continue
        seen.add(node)
        node.classList.add('vv-wait')
        observer.observe(node)
      }
    }
    scan(main)
    // MutationObserver callbacks run before paint, so new blocks never flash in early
    const mutations = new MutationObserver((list) => {
      for (const record of list)
        record.addedNodes.forEach((node) => node.nodeType === 1 && scan(node))
    })
    mutations.observe(main, { childList: true, subtree: true })
    return () => {
      mutations.disconnect()
      observer.disconnect()
      main.querySelectorAll('.vv-wait, .vv-in').forEach((node) => {
        node.classList.remove('vv-wait', 'vv-in')
      })
    }
  }, [enabled])
}

/** The header slides away while reading down the page and comes back on the way up */
function useHeaderTuck(enabled) {
  useEffect(() => {
    const root = document.documentElement
    if (!enabled) return
    let last = scrollY,
      frame = 0
    const update = () => {
      frame = 0
      const y = scrollY,
        delta = y - last
      if (Math.abs(delta) < 6) return
      root.toggleAttribute('data-vv-tuck', delta > 0 && y > 140)
      last = y
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      root.removeAttribute('data-vv-tuck')
    }
  }, [enabled])
}

/** Scrolling fast stirs the paint: the flow and the grain speed up a little, then settle */
function useScrollBoost(boost, enabled) {
  useEffect(() => {
    if (!enabled) return
    let lastY = scrollY,
      lastT = performance.now()
    const onScroll = () => {
      const now = performance.now(),
        speed = Math.abs(scrollY - lastY) / Math.max(16, now - lastT)
      lastY = scrollY
      lastT = now
      const kick = Math.min(1.2, Math.max(0, (speed - 0.5) * 0.55))
      if (kick > boost.current) boost.current = kick
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [boost, enabled])
}

/**
 * Apple-style large title: once the page's big title scrolls under the header it fades
 * away (CSS) and the header takes it over, in place of the space's tagline; while the
 * header is tucked away a small chip keeps it in sight.
 */
function useCompactTitle(enabled, pathname, setTitle) {
  useEffect(() => {
    const root = document.documentElement,
      main = document.getElementById('main')
    if (!enabled || !main) return
    let heading = null,
      observer = null,
      frame = 0
    const watch = () => {
      frame = 0
      const next = main.querySelector(PAGE_TITLE),
        text = next?.textContent.trim() || ''
      setTitle(text)
      root.style.setProperty('--vv-title', JSON.stringify(text))
      if (next === heading) return
      observer?.disconnect()
      heading = next
      root.removeAttribute('data-vv-titled')
      if (!next) return
      const top = document.querySelector('.site-header')?.offsetHeight || 60
      observer = new IntersectionObserver(
        ([entry]) =>
          root.toggleAttribute(
            'data-vv-titled',
            !entry.isIntersecting && entry.boundingClientRect.top < top,
          ),
        { rootMargin: `-${top}px 0px 0px 0px` },
      )
      observer.observe(next)
    }
    watch()
    const mutations = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(watch)
    })
    mutations.observe(main, { childList: true, subtree: true, characterData: true })
    return () => {
      cancelAnimationFrame(frame)
      mutations.disconnect()
      observer?.disconnect()
      root.removeAttribute('data-vv-titled')
      root.style.removeProperty('--vv-title')
    }
  }, [enabled, pathname, setTitle])
}

/**
 * A card that opens its own page in the same space grows into that page's header
 * (a shared-element view transition). Other spaces get the curtain instead.
 */
function useCardMorph(enabled, router) {
  useEffect(() => {
    const root = document.documentElement
    if (!enabled || typeof document.startViewTransition !== 'function') return
    const onClick = (event) => {
      if (event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const target = event.target instanceof Element ? event.target : null,
        link = target?.closest('a[href]'),
        card = link?.closest(MORPH_FROM)
      if (!card || (link.target && link.target !== '_self') || link.hasAttribute('download')) return
      if (motionReduced()) return
      const url = new URL(link.href, location.href)
      if (url.origin !== location.origin || url.pathname === location.pathname) return
      if (siteForPath(url.pathname).key !== siteForPath(location.pathname).key) return
      // the card takes over this click: the link would navigate before the old page is captured
      event.preventDefault()
      event.stopPropagation()
      card.style.viewTransitionName = 'vv-card'
      root.dataset.vvMorphing = ''
      let header = null
      const transition = document.startViewTransition(async () => {
        router.push(url.pathname + url.search + url.hash)
        // wait for the new page to replace the old one (rendering is paused meanwhile)
        const start = Date.now()
        while (Date.now() - start < 900) {
          await new Promise((resolve) => setTimeout(resolve, 25))
          if (
            location.pathname === url.pathname &&
            !card.isConnected &&
            document.querySelector(MORPH_TO)
          )
            break
        }
        card.style.viewTransitionName = ''
        header = document.querySelector(MORPH_TO)
        if (header) header.style.viewTransitionName = 'vv-card'
      })
      transition.ready.catch(() => {})
      transition.finished
        .catch(() => {})
        .finally(() => {
          card.style.viewTransitionName = ''
          if (header) header.style.viewTransitionName = ''
          delete root.dataset.vvMorphing
        })
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [enabled, router])
}

/**
 * Something got done: "+XP" flies out of the checkbox in the space's colour with a small
 * burst, and the last thing of the day gets a short full-screen "Done".
 */
function Rewards({ t }) {
  const [chips, setChips] = useState([]),
    [finale, setFinale] = useState(null),
    count = useRef(0)
  useEffect(() => {
    const timers = new Set()
    const later = (fn, ms) => {
      const id = setTimeout(() => {
        timers.delete(id)
        fn()
      }, ms)
      timers.add(id)
    }
    const onReward = (event) => {
      const { x, y, xp, kind, site, allDone } = event.detail || {},
        id = ++count.current
      const text = kind === 'habit' || !xp ? '✓' : `+${xp} XP`
      const [left, top] = onPage(x, y)
      setChips((list) => [...list.slice(-4), { id, x: left, y: top, text, site }])
      later(() => setChips((list) => list.filter((chip) => chip.id !== id)), 1500)
      if (allDone) later(() => setFinale({ id, site, kind }), 520)
    }
    window.addEventListener(REWARD_EVENT, onReward)
    return () => {
      window.removeEventListener(REWARD_EVENT, onReward)
      timers.forEach(clearTimeout)
    }
  }, [])
  useEffect(() => {
    if (!finale) return
    const close = () => setFinale(null)
    const id = setTimeout(close, 2400)
    const onKey = (event) => event.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(id)
      window.removeEventListener('keydown', onKey)
    }
  }, [finale])
  return (
    <>
      {chips.map((chip) => (
        <span
          key={chip.id}
          className="vv-reward"
          data-site={chip.site}
          style={{ left: chip.x, top: chip.y }}
        >
          <span className="vv-reward-burst">
            {Array.from({ length: 8 }, (_, i) => (
              <i key={i} style={{ '--a': `${i * 45 + 22}deg` }} />
            ))}
          </span>
          <b className="vv-reward-chip">{chip.text}</b>
        </span>
      ))}
      {finale && (
        <div
          className="vv-finale"
          data-site={finale.site}
          key={finale.id}
          onClick={() => setFinale(null)}
        >
          <p>
            <em>{t('Готово', 'Done')}</em>
            <small>
              {finale.kind === 'habit'
                ? t('Все привычки на сегодня', 'Every habit for today')
                : t('Все дела на сегодня', 'Everything for today')}
            </small>
          </p>
        </div>
      )}
    </>
  )
}

/**
 * Going to another space: a curtain in the new space's colours covers the page before
 * it paints and lifts away. Inside one space the page only blurs in (CSS).
 */
function useCurtain(ref, pathname, enabled) {
  const space = siteForPath(pathname).key,
    previous = useRef(space)
  useLayoutEffect(() => {
    const curtain = ref.current
    if (previous.current === space) return
    previous.current = space
    if (!enabled || !curtain) return
    curtain.classList.remove('is-lifting')
    // restart the animation on every space change
    void curtain.offsetWidth
    curtain.classList.add('is-lifting')
  }, [ref, space, enabled])
}

/**
 * The vivid style: a living, grainy paint in the space's colours behind everything
 * (the grain stays in the background, under the blocks), plus the cursor ring, rim
 * lights, the space curtain and scroll reveals. On a touch screen the paint is lighter
 * and the mouse-only effects are skipped. Off when Chronicle's own animation setting is
 * off; the device "reduce motion" flag is ignored on purpose.
 */
export default function VividLayer() {
  const { theme, settings, touch, t } = useApp(),
    off = useMotionOff(),
    pathname = usePathname(),
    router = useRouter(),
    [ramp, setRamp] = useState(null),
    [mood, setMood] = useState('day'),
    [title, setTitle] = useState(''),
    ring = useRef(null),
    label = useRef(null),
    words = useRef({}),
    boost = useRef(0),
    curtain = useRef(null),
    dark = theme === 'dark',
    mouse = !off && !touch,
    space = siteForPath(pathname)
  words.current = { drag: t('Тянуть', 'Drag') }
  // the time of day where the user lives, checked every ten minutes
  useEffect(() => {
    const read = () => setMood(moodAt(localHour(settings.timezone)))
    read()
    const id = setInterval(read, 10 * 60 * 1000)
    return () => clearInterval(id)
  }, [settings.timezone])
  useEffect(() => {
    const root = document.documentElement
    root.dataset.vvMood = mood
    return () => delete root.dataset.vvMood
  }, [mood])
  // re-read the colours when the space, accent, theme or time of day changes (after the CSS transition)
  useEffect(() => {
    setRamp(readRamp(dark, mood))
    const id = setTimeout(() => setRamp(readRamp(dark, mood)), 720)
    return () => clearTimeout(id)
  }, [pathname, settings.accent, dark, mood])
  // the header shows the page title only when it says more than the space's own name
  useEffect(() => {
    const root = document.documentElement,
      same = !title || title.toLowerCase() === t(...space.name).toLowerCase()
    root.toggleAttribute('data-vv-title-same', same)
    return () => root.removeAttribute('data-vv-title-same')
  }, [title, space, t])
  usePointerEffects(mouse)
  useCursorRing(ring, label, words, mouse, pathname)
  useReveal(!off)
  useHeaderTuck(!off)
  useCurtain(curtain, pathname, !off)
  useScrollBoost(boost, !off)
  useCompactTitle(true, pathname, setTitle)
  useCardMorph(!off, router)
  return (
    <div className="vivid-layer" aria-hidden="true">
      {ramp && (
        <div className="vivid-paint">
          <Grainient
            colors={ramp}
            type="linear"
            angle={dark ? 125 : 135}
            bands={1.2}
            speed={off ? 0 : touch ? 0.55 : 0.8}
            flow={0.9}
            scale={1.15}
            softness={1}
            silk={0.45}
            grainAmount={dark ? 0.075 : 0.05}
            grainSize={1.3}
            grainAnimated={!off && !touch}
            contrast={1.05}
            saturation={dark ? 1.1 : 1}
            interactive={mouse}
            stir={1.1}
            clickSwirl={!off}
            lightMode={!dark}
            dpr={touch ? 1 : Math.min(1.5, window.devicePixelRatio || 1)}
            boost={boost}
          />
        </div>
      )}
      <div className="vivid-veil" />
      <div className="vivid-curtain" ref={curtain}>
        <span>{t(...space.name)}</span>
      </div>
      {title && (
        <div className="vv-title-chip" data-site={space.key}>
          <span>{title}</span>
        </div>
      )}
      {!off && <Rewards t={t} />}
      {mouse && (
        <>
          <div className="vv-cursor" ref={ring} />
          <div className="vv-cursor-label" ref={label}>
            <span />
          </div>
        </>
      )}
    </div>
  )
}
