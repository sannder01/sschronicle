'use client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useApp } from '../AppContext'
import { useMotionOff } from '../motion'
import { siteForPath } from '../sites'
import Grainient from '../vendor/react-bits/Grainient'

// cards that follow the pointer with a light on the rim and a small 3D tilt
const TILT =
  '.habit-card, .challenge-card, .lab-card, .relic-card, .hub-card, .overview-card, .quest-card, .site-tile, .note-card, .lm-card, .style-card, .stat-card'
const SPOT = `.panel, .glass, ${TILT}`
const MAGNET = '.button, .icon-button, .site-fab-button, .site-account, .site-home'
// blocks that rise in as they scroll into view
const REVEAL = `.page-header, .panel, .empty-state, .task-row, .folder-row, ${TILT}`
// where the cursor ring grows, and where it steps aside for the text caret
const HOVERABLE = 'a, button, [role="button"], [role="tab"], label, summary, select, .task-row'
const TYPING = 'input, textarea, [contenteditable="true"], .tiptap'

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

/** The space's colours as a dark-to-light ramp for the grainy background */
function readRamp(dark) {
  const shell = document.querySelector('.app-shell')
  if (!shell) return null
  const css = getComputedStyle(shell),
    bg = toRgb(css.getPropertyValue('--bg'), dark ? [10, 10, 12] : [246, 246, 248]),
    one = toRgb(css.getPropertyValue('--site-1'), [90, 200, 250]),
    two = toRgb(css.getPropertyValue('--site-2'), [175, 82, 222])
  if (dark)
    return [
      hex(mix(bg, [0, 0, 0], 0.4)),
      hex(mix(two, bg, 0.72)),
      hex(mix(two, bg, 0.3)),
      hex(one),
      hex(mix(one, [255, 255, 255], 0.55)),
    ]
  return [
    hex(mix(bg, [255, 255, 255], 0.6)),
    hex(mix(one, bg, 0.7)),
    hex(mix(two, bg, 0.45)),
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
          y = event.clientY - box.top
        card.style.setProperty('--vv-x', `${x}px`)
        card.style.setProperty('--vv-y', `${y}px`)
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
    const onLeave = () => {
      resetSpot()
      resetMagnet()
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      onLeave()
    }
  }, [enabled])
}

/** A ring that eases after the mouse, grows over controls and hides over text fields */
function useCursorRing(ref, enabled) {
  useEffect(() => {
    const ring = ref.current
    if (!enabled || !ring) return
    let x = -100,
      y = -100,
      rx = -100,
      ry = -100,
      frame = 0,
      shown = false
    const tick = () => {
      rx += (x - rx) * 0.2
      ry += (y - ry) * 0.2
      // position goes in translate, not transform: the hover scale must not scale the offset too
      ring.style.translate = `${rx.toFixed(1)}px ${ry.toFixed(1)}px`
      frame = Math.abs(x - rx) + Math.abs(y - ry) > 0.2 ? requestAnimationFrame(tick) : 0
    }
    const onMove = (event) => {
      if (event.pointerType !== 'mouse') return
      x = event.clientX
      y = event.clientY
      if (!shown) {
        rx = x
        ry = y
        shown = true
        ring.dataset.on = ''
      }
      const target = event.target instanceof Element ? event.target : null
      const typing = !!target?.closest(TYPING),
        hover = !typing && !!target?.closest(HOVERABLE)
      ring.toggleAttribute('data-typing', typing)
      ring.toggleAttribute('data-hover', hover)
      if (!frame) frame = requestAnimationFrame(tick)
    }
    const onDown = () => ring.setAttribute('data-down', '')
    const onUp = () => ring.removeAttribute('data-down')
    const onLeave = () => {
      shown = false
      delete ring.dataset.on
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('pointerup', onUp, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      document.documentElement.removeEventListener('pointerleave', onLeave)
    }
  }, [ref, enabled])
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
    [ramp, setRamp] = useState(null),
    ring = useRef(null),
    curtain = useRef(null),
    dark = theme === 'dark',
    mouse = !off && !touch
  // re-read the colours when the space, accent or theme changes (after the CSS transition)
  useEffect(() => {
    setRamp(readRamp(dark))
    const id = setTimeout(() => setRamp(readRamp(dark)), 720)
    return () => clearTimeout(id)
  }, [pathname, settings.accent, dark])
  usePointerEffects(mouse)
  useCursorRing(ring, mouse)
  useReveal(!off)
  useHeaderTuck(!off)
  useCurtain(curtain, pathname, !off)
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
          />
        </div>
      )}
      <div className="vivid-veil" />
      <div className="vivid-curtain" ref={curtain}>
        <span>{t(...siteForPath(pathname).name)}</span>
      </div>
      {mouse && <div className="vv-cursor" ref={ring} />}
    </div>
  )
}
