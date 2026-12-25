'use client'
// beUI - Range Slider, ruler (MIT, https://beui.dev/components/motion/range-slider): the needle
// stays and the scale moves under it; a flick keeps going and settles on the nearest tick.
import { animate, motion, useMotionValue, useMotionValueEvent } from 'motion/react'
import { useEffect, useMemo, useRef } from 'react'
import { useMotionOff } from '@/components/motion'
import './RulerSlider.css'

const SPRING_SNAP = { type: 'spring', stiffness: 500, damping: 40, mass: 0.6 }
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

/** Whole steps of 1. With `readOnly` it only shows `value`, which may then be a fraction. */
export default function RulerSlider({
  value,
  onValueChange,
  min = 0,
  max = 100,
  gap = 14,
  majorEvery = 5,
  readOnly = false,
  label,
  valueText,
}) {
  const reduce = useMotionOff()
  const current = clamp(value, min, max),
    maxOffset = (max - min) * gap
  const x = useMotionValue(-(current - min) * gap)
  // while a drag or its momentum runs, x owns the value; otherwise the value owns x
  const interacting = useRef(false),
    holding = useRef(false),
    gesture = useRef(0),
    sent = useRef(current)
  const ticks = useMemo(
    () => Array.from({ length: max - min + 1 }, (_, index) => min + index),
    [min, max],
  )
  const commit = (next) => {
    const whole = clamp(Math.round(next), min, max)
    if (whole === sent.current) return
    sent.current = whole
    onValueChange?.(whole)
  }
  useEffect(() => {
    // a value the scale did not send itself (a preset button) wins over its momentum
    const outside = current !== sent.current
    sent.current = current
    if (interacting.current && !readOnly && !outside) return
    gesture.current++
    interacting.current = false
    x.stop()
    x.set(-(current - min) * gap)
  }, [current, min, gap, x, readOnly])
  useMotionValueEvent(x, 'change', (at) => {
    if (interacting.current && !readOnly) commit(min - at / gap)
  })
  const snap = () => {
    const target = -(clamp(Math.round(min - x.get() / gap), min, max) - min) * gap,
      id = ++gesture.current
    if (reduce) {
      x.set(target)
      interacting.current = false
      return
    }
    animate(x, target, SPRING_SNAP).then(() => {
      if (gesture.current === id) interacting.current = false
    })
  }
  const onKeyDown = (event) => {
    const next = {
      ArrowRight: current + 1,
      ArrowUp: current + 1,
      ArrowLeft: current - 1,
      ArrowDown: current - 1,
      PageUp: current + majorEvery,
      PageDown: current - majorEvery,
      Home: min,
      End: max,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    x.stop()
    gesture.current++
    interacting.current = false
    commit(next)
  }
  const slider = readOnly
    ? { 'aria-hidden': true }
    : {
        role: 'slider',
        tabIndex: 0,
        'aria-label': label,
        'aria-valuemin': min,
        'aria-valuemax': max,
        'aria-valuenow': current,
        'aria-valuetext': valueText,
        onKeyDown,
      }
  return (
    <div className={`ruler ${readOnly ? 'is-read-only' : ''}`} {...slider}>
      <div className="ruler-window">
        <motion.div
          className="ruler-scale"
          drag={readOnly ? false : 'x'}
          dragConstraints={{ left: -maxOffset, right: 0 }}
          dragElastic={0.03}
          dragMomentum={!reduce}
          dragTransition={{ power: 0.22, timeConstant: 320 }}
          onDragStart={() => {
            gesture.current++
            interacting.current = true
            holding.current = true
          }}
          onDragTransitionEnd={() => {
            if (!holding.current) snap()
          }}
          onDragEnd={() => {
            holding.current = false
            if (reduce) snap()
          }}
          style={{ x, marginLeft: -gap / 2, width: maxOffset + gap }}
        >
          {ticks.map((tick) => (
            <span
              key={tick}
              className={`ruler-tick ${tick % majorEvery === 0 ? 'is-major' : ''}`}
              style={{ left: (tick - min) * gap + gap / 2 }}
            >
              {tick % majorEvery === 0 && <small>{tick}</small>}
            </span>
          ))}
        </motion.div>
      </div>
      <span className="ruler-needle" aria-hidden="true" />
    </div>
  )
}
