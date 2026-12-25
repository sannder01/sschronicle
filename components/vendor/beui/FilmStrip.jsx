'use client'
// beUI - Timeline (MIT, https://beui.dev/components/motion/timeline), redrawn as a film strip:
// its drag, flick, wheel, glide and keyboard stay; the cards became frames of one moving film.
import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useMotionOff } from '@/components/motion'
import './FilmStrip.css'

const GLIDE_SPRING = { stiffness: 120, damping: 24, mass: 1 }
const FLICK_MOMENTUM = 0.3
const MAX_FLICK_FRAMES = 4
const DRAG_THRESHOLD = 4
const RUBBER_BAND = 0.3
const GAP = 10
const HOLES = 8 // sprocket holes per frame

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

/**
 * frames: [{ id, label, className?, accent?, edge?, content, extra? }]. `content` sits inside the
 * frame's own button; `extra` (a tick, for example) stays outside it. A frame away from the centre
 * is brought there by a click, the one in the centre is opened.
 */
export default function FilmStrip({
  frames,
  value,
  onValueChange,
  onOpen,
  frameWidth = 232,
  label,
  hint,
}) {
  const reduce = useMotionOff()
  const last = Math.max(0, frames.length - 1)
  const activeIndex = Math.max(
    0,
    frames.findIndex((frame) => frame.id === value),
  )
  const stage = useRef(null),
    buttons = useRef([]),
    glide = useRef(null),
    gliding = useRef(false),
    dragging = useRef(false),
    drag = useRef({ id: -1 })
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = stage.current
    setWidth(el.clientWidth)
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const card = Math.round(Math.min(frameWidth, (width || 800) * 0.64)),
    step = card + GAP

  // position in frames: frame i is in the centre at scroll = i
  const scroll = useMotionValue(activeIndex)
  const x = useTransform(scroll, (at) => -at * step)
  const latest = useRef({})
  // the film stays put when frames are added or removed before the one in the centre
  const shown = useRef({ id: frames[activeIndex]?.id, index: activeIndex })
  useLayoutEffect(() => {
    const id = frames[activeIndex]?.id
    latest.current = { frames, activeIndex, onValueChange, step, last }
    if (shown.current.id === id && shown.current.index !== activeIndex) {
      const at = scroll.get() + activeIndex - shown.current.index
      glide.current?.stop()
      gliding.current = true
      scroll.jump(at)
      gliding.current = false
    }
    shown.current = { id, index: activeIndex }
  })
  // a new frame width moves the film without a scroll change
  useLayoutEffect(() => {
    x.jump(-scroll.get() * step)
  }, [step, x, scroll])

  const commit = useCallback((index) => {
    const now = latest.current,
      frame = now.frames[index]
    if (!frame || index === now.activeIndex) return
    now.activeIndex = index
    now.onValueChange?.(frame.id)
  }, [])
  useEffect(
    () =>
      scroll.on('change', (at) => {
        // a glide has already committed where it is going
        if (!gliding.current) commit(clamp(Math.round(at), 0, latest.current.last))
      }),
    [scroll, commit],
  )
  const stopGlide = useCallback(() => {
    gliding.current = false
    glide.current?.stop()
    glide.current = null
  }, [])
  const glideTo = useCallback(
    (to, velocity = scroll.getVelocity()) => {
      stopGlide()
      commit(to)
      if (reduce) return scroll.jump(to)
      gliding.current = true
      glide.current = animate(scroll, to, {
        type: 'spring',
        ...GLIDE_SPRING,
        velocity,
        restDelta: 0.001,
        onComplete: () => {
          gliding.current = false
          glide.current = null
        },
      })
    },
    [scroll, stopGlide, commit, reduce],
  )
  // follow a value changed from outside
  useEffect(() => {
    if (dragging.current || gliding.current) return
    if (Math.abs(scroll.get() - activeIndex) < 0.5) return
    glideTo(activeIndex)
  }, [activeIndex, scroll, glideTo])
  useEffect(() => stopGlide, [stopGlide])

  const onKeyDown = (event, index) => {
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: last }[event.key]
    if (next === undefined) return
    event.preventDefault()
    const target = clamp(next, 0, last)
    glideTo(target)
    buttons.current[target]?.focus({ preventScroll: true })
  }
  const onPointerDown = (event) => {
    if (event.button !== 0) return
    stopGlide()
    const now = performance.now(),
      at = event.clientX
    drag.current = {
      id: event.pointerId,
      startX: at,
      startScroll: scroll.get(),
      moved: false,
      lastX: at,
      lastT: now,
      prevX: at,
      prevT: now,
    }
    dragging.current = true
  }
  const onPointerMove = (event) => {
    const d = drag.current
    if (!dragging.current || event.pointerId !== d.id) return
    const dx = event.clientX - d.startX
    if (!d.moved) {
      if (Math.abs(dx) < DRAG_THRESHOLD) return
      // captured only once it is a drag, so a plain press still clicks the frame
      d.moved = true
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {}
    }
    const raw = d.startScroll - dx / step
    scroll.set(raw < 0 ? raw * RUBBER_BAND : raw > last ? last + (raw - last) * RUBBER_BAND : raw)
    d.prevX = d.lastX
    d.prevT = d.lastT
    d.lastX = event.clientX
    d.lastT = performance.now()
  }
  const onPointerUp = (event) => {
    const d = drag.current
    if (!dragging.current || event.pointerId !== d.id) return
    dragging.current = false
    if (!d.moved) {
      // a press that caught a glide half way still has to settle
      if (Math.abs(scroll.get() - Math.round(scroll.get())) > 0.01)
        glideTo(clamp(Math.round(scroll.get()), 0, last), 0)
      return
    }
    const dt = d.lastT - d.prevT,
      velocity = dt > 0 ? (-(d.lastX - d.prevX) / dt / step) * 1000 : 0
    const projected =
      scroll.get() + clamp(velocity * FLICK_MOMENTUM, -MAX_FLICK_FRAMES, MAX_FLICK_FRAMES)
    glideTo(clamp(Math.round(projected), 0, last), velocity)
  }
  // sideways wheel moves the film, vertical wheel is left to the page
  useEffect(() => {
    const el = stage.current
    let timer
    const onWheel = (event) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
      event.preventDefault()
      stopGlide()
      const { step, last } = latest.current
      scroll.set(clamp(scroll.get() + event.deltaX / step, -0.3, last + 0.3))
      clearTimeout(timer)
      timer = setTimeout(
        () => glideTo(clamp(Math.round(scroll.get()), 0, latest.current.last), 0),
        140,
      )
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', onWheel)
      clearTimeout(timer)
    }
  }, [scroll, stopGlide, glideTo])

  return (
    <section
      ref={stage}
      className="film"
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{ '--film-frame': card + 'px', '--film-pitch': step / HOLES + 'px' }}
    >
      {hint && <p className="sr-only">{hint}</p>}
      <motion.div className="film-strip" style={{ x, marginLeft: -card / 2 }}>
        <span className="film-holes" aria-hidden="true" />
        <span className="film-base" aria-hidden="true" />
        <span className="film-holes is-bottom" aria-hidden="true" />
        <ul>
          {frames.map((frame, index) => {
            const active = index === activeIndex
            return (
              <li
                key={frame.id}
                className={`film-cell ${frame.className || ''}`}
                data-active={active || undefined}
                data-accent={frame.accent}
                style={{ left: index * step }}
              >
                <span className="film-edge" aria-hidden="true">
                  {frame.edge}
                </span>
                <div className="film-frame">
                  <button
                    ref={(node) => {
                      buttons.current[index] = node
                    }}
                    type="button"
                    className="film-open"
                    tabIndex={active ? 0 : -1}
                    aria-current={active || undefined}
                    aria-label={frame.label}
                    onClick={() => (active ? onOpen?.(frame) : glideTo(index))}
                    onKeyDown={(event) => onKeyDown(event, index)}
                  >
                    {frame.content}
                  </button>
                  {frame.extra}
                </div>
              </li>
            )
          })}
        </ul>
      </motion.div>
    </section>
  )
}
