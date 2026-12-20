'use client'
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useApp } from '../AppContext'
import { useMotionOff } from '../motion'
import Aurora from '../vendor/react-bits/Aurora'
import Particles from '../vendor/react-bits/Particles'
import SplashCursor from '../vendor/react-bits/SplashCursor'
import ClickSpark from '../vendor/react-bits/ClickSpark'
import Noise from '../vendor/react-bits/Noise'

// cards that follow the pointer with a light and a small 3D tilt
const TILT =
  '.habit-card, .challenge-card, .lab-card, .relic-card, .hub-card, .overview-card, .quest-card, .site-tile, .note-card, .lm-card, .style-card, .stat-card'
const SPOT = `.panel, .glass, ${TILT}`
const MAGNET = '.button, .icon-button, .site-fab-button, .site-account, .site-home'
// blocks that rise in as they scroll into view
const REVEAL = `.page-header, .panel, .empty-state, .task-row, .folder-row, ${TILT}`

/** any CSS colour as #rrggbb, for the WebGL components */
function toHex(color, fallback) {
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx || !color) return fallback
  ctx.fillStyle = fallback
  ctx.fillStyle = color.trim()
  return /^#[0-9a-f]{6}$/i.test(ctx.fillStyle) ? ctx.fillStyle : fallback
}

function readPalette() {
  const shell = document.querySelector('.app-shell')
  if (!shell) return null
  const css = getComputedStyle(shell)
  return {
    accent: toHex(css.getPropertyValue('--accent'), '#888888'),
    site1: toHex(css.getPropertyValue('--site-1'), '#5ac8fa'),
    site2: toHex(css.getPropertyValue('--site-2'), '#af52de'),
    text: toHex(css.getPropertyValue('--text'), '#ffffff'),
  }
}

/** Pointer light, tilt and magnetic pull, from one listener for the whole page */
function usePointerEffects(enabled) {
  useEffect(() => {
    if (!enabled) return
    let spot = null,
      magnet = null,
      frame = 0,
      last = null
    const resetSpot = () => {
      if (!spot) return
      spot.classList.remove('vv-hot')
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
        card?.classList.add('vv-hot')
      }
      if (card) {
        const box = card.getBoundingClientRect(),
          x = event.clientX - box.left,
          y = event.clientY - box.top
        card.style.setProperty('--vv-x', `${x}px`)
        card.style.setProperty('--vv-y', `${y}px`)
        if (card.matches(TILT) && box.width < 640 && box.height < 520) {
          card.style.setProperty('--vv-rx', `${((y / box.height - 0.5) * -7).toFixed(2)}deg`)
          card.style.setProperty('--vv-ry', `${((x / box.width - 0.5) * 7).toFixed(2)}deg`)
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
          pull.style.setProperty('--vv-mx', `${Math.max(-6, Math.min(6, dx * 0.22)).toFixed(1)}px`)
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
          setTimeout(done, 1600)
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

/**
 * The vivid style's living background and pointer effects: an aurora in the space's
 * colours, drifting particles, film grain, a fluid trail behind the cursor and sparks on
 * click. Off when Chronicle's own animation setting is off (the device flag is ignored).
 */
export default function VividLayer() {
  const { theme, settings } = useApp(),
    off = useMotionOff(),
    pathname = usePathname(),
    [palette, setPalette] = useState(null),
    dark = theme === 'dark'
  // re-read the colours when the space, accent or theme changes (after the CSS transition)
  useEffect(() => {
    setPalette(readPalette())
    const id = setTimeout(() => setPalette(readPalette()), 700)
    return () => clearTimeout(id)
  }, [pathname, settings.accent, theme])
  usePointerEffects(!off)
  useReveal(!off)
  if (!palette) return null
  const { accent, site1, site2, text } = palette
  return (
    <div className="vivid-layer" aria-hidden="true">
      <div className="vivid-sky">
        <Aurora
          colorStops={[site1, accent === text ? site2 : accent, site2]}
          amplitude={1.1}
          blend={0.6}
          speed={0.55}
          layers={2}
          glow={0.75}
          opacity={dark ? 0.7 : 0.5}
          lightMode={!dark}
          mouseInteraction
          paused={off}
        />
      </div>
      <div className="vivid-stars">
        <Particles
          particleCount={dark ? 180 : 120}
          particleSpread={12}
          speed={0.06}
          particleColors={[text, site1, site2]}
          particleBaseSize={70}
          sizeRandomness={1.2}
          alphaParticles
          glow={0.7}
          twinkle={0.6}
          hoverEffect="parallax"
          particleHoverFactor={1.4}
          clickBurst={false}
          opacity={dark ? 0.85 : 0.55}
          lightMode={!dark}
          paused={off}
        />
      </div>
      {!off && (
        <>
          <Noise fixed opacity={dark ? 0.07 : 0.05} fps={18} blendMode="overlay" zIndex={1} />
          <SplashCursor
            colors={[accent === text ? site1 : accent, site1, site2]}
            rainbow={false}
            intensity={dark ? 0.55 : 0.4}
            size={0.8}
            trail={0.7}
            quality="low"
            intro={false}
            clickSplash
            theme={dark ? 'dark' : 'light'}
            zIndex={30}
          />
          <ClickSpark
            global
            sparkColor={[accent, site1, site2]}
            shape="star"
            sparkCount={10}
            sparkRadius={34}
            sparkSize={12}
            duration={620}
            easing="spring"
            glow={0.8}
            ring
            style={{ position: 'fixed', inset: 0, zIndex: 95, pointerEvents: 'none' }}
          />
        </>
      )}
    </div>
  )
}
