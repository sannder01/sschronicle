'use client'
/* React Bits — Bubble Menu (c) David Haz, MIT + Commons Clause.
   Chronicle changes: the toggle bubble sits inline (in the site header), the logo bubble is
   optional, items are Next.js links with an icon and an active state, the open menu closes
   on Escape, on a pick or on a tap outside the pills, and the pills scroll on small screens. */
import Link from 'next/link'
import { useState, useRef, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { gsap } from 'gsap'

import './BubbleMenu.css'

export default function BubbleMenu({
  logo,
  className,
  style,
  menuAriaLabel = 'Toggle menu',
  listAriaLabel = 'Menu links',
  menuBg = '#fff',
  menuContentColor = '#111',
  hoverBg = '#f3f4f6',
  hoverColor,
  items = [],
  animationEase = 'back.out(1.5)',
  animationDuration = 0.5,
  staggerDelay = 0.05,
  openEvent,
}) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [showOverlay, setShowOverlay] = useState(false)

  const overlayRef = useRef(null)
  const bubblesRef = useRef([])
  const labelRefs = useRef([])
  const toggleRef = useRef(null)

  const setOpen = useCallback((next) => {
    if (next) setShowOverlay(true)
    setIsMenuOpen(next)
  }, [])

  // Chronicle: other controls (the corner button's "All") can open the menu with an event
  useEffect(() => {
    if (!openEvent) return
    const onOpen = () => setOpen(true)
    window.addEventListener(openEvent, onOpen)
    return () => window.removeEventListener(openEvent, onOpen)
  }, [openEvent, setOpen])

  // the page under the menu stays still, and other floating controls step aside
  useEffect(() => {
    if (!isMenuOpen) return
    document.body.dataset.bubbleMenu = 'open'
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      toggleRef.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      delete document.body.dataset.bubbleMenu
    }
  }, [isMenuOpen, setOpen])

  useEffect(() => {
    const overlay = overlayRef.current
    const bubbles = bubblesRef.current.filter(Boolean)
    const labels = labelRefs.current.filter(Boolean)

    if (!overlay || !bubbles.length) return

    if (isMenuOpen) {
      gsap.set(overlay, { display: 'flex' })
      gsap.killTweensOf([overlay, ...bubbles, ...labels])
      gsap.fromTo(overlay, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, ease: 'power2.out' })
      gsap.set(bubbles, { scale: 0, transformOrigin: '50% 50%' })
      gsap.set(labels, { y: 24, autoAlpha: 0 })

      bubbles.forEach((bubble, i) => {
        const delay = i * staggerDelay + gsap.utils.random(-0.03, 0.03)
        const tl = gsap.timeline({ delay: Math.max(0, delay) })

        tl.to(bubble, {
          scale: 1,
          duration: animationDuration,
          ease: animationEase,
        })
        if (labels[i]) {
          tl.to(
            labels[i],
            {
              y: 0,
              autoAlpha: 1,
              duration: animationDuration,
              ease: 'power3.out',
            },
            `-=${animationDuration * 0.9}`,
          )
        }
      })
    } else if (showOverlay) {
      gsap.killTweensOf([overlay, ...bubbles, ...labels])
      gsap.to(labels, {
        y: 24,
        autoAlpha: 0,
        duration: 0.2,
        ease: 'power3.in',
      })
      gsap.to(overlay, { autoAlpha: 0, duration: 0.25, delay: 0.05, ease: 'power2.in' })
      gsap.to(bubbles, {
        scale: 0,
        duration: 0.2,
        ease: 'power3.in',
        onComplete: () => {
          gsap.set(overlay, { display: 'none' })
          setShowOverlay(false)
        },
      })
    }
  }, [isMenuOpen, showOverlay, animationEase, animationDuration, staggerDelay])

  return (
    <>
      <div className={['bubble-menu', className].filter(Boolean).join(' ')} style={style}>
        {logo && (
          <div className="bubble logo-bubble" style={{ background: menuBg }}>
            <span className="logo-content">{logo}</span>
          </div>
        )}

        <button
          ref={toggleRef}
          type="button"
          className={`bubble toggle-bubble menu-btn ${isMenuOpen ? 'open' : ''}`}
          onClick={() => setOpen(!isMenuOpen)}
          aria-label={menuAriaLabel}
          aria-expanded={isMenuOpen}
          style={{ background: menuBg }}
        >
          <span className="menu-line" style={{ background: menuContentColor }} />
          <span className="menu-line short" style={{ background: menuContentColor }} />
        </button>
      </div>
      {showOverlay &&
        createPortal(
          <div
            ref={overlayRef}
            className="bubble-menu-items"
            onClick={(event) => event.target === event.currentTarget && setOpen(false)}
          >
            <ul className="pill-list" aria-label={listAriaLabel}>
              {items.map((item, idx) => (
                <li key={item.href} className="pill-col">
                  <Link
                    href={item.href}
                    aria-current={item.active ? 'page' : undefined}
                    className={`pill-link${item.active ? ' active' : ''}`}
                    onClick={() => setOpen(false)}
                    style={{
                      '--item-rot': `${item.rotation ?? 0}deg`,
                      '--pill-bg': menuBg,
                      '--pill-color': menuContentColor,
                      '--hover-bg': hoverBg,
                      '--hover-color': hoverColor || menuContentColor,
                    }}
                    ref={(el) => {
                      bubblesRef.current[idx] = el
                    }}
                  >
                    <span
                      className="pill-label"
                      ref={(el) => {
                        labelRefs.current[idx] = el
                      }}
                    >
                      {item.icon}
                      {item.label}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>,
          toggleRef.current?.closest('.app-shell') || document.body,
        )}
    </>
  )
}
