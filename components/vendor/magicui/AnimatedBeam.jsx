'use client'
/* Adapted from Magic UI "Animated Beam" (https://magicui.design), MIT.
   Ported from TS + Tailwind to JSX + CSS. Follows the app's own motion setting instead of the
   device's, moves at an even pace, watches both ends as well as the container, and can stay a plain line (`still`). */
import { useEffect, useId, useState } from 'react'
import { MotionConfig, motion } from 'motion/react'
import './AnimatedBeam.css'

export default function AnimatedBeam({
  containerRef,
  fromRef,
  toRef,
  curvature = 0,
  reverse = false,
  duration = 5,
  delay = 0,
  pathColor = 'gray',
  pathWidth = 2,
  pathOpacity = 0.2,
  gradientStartColor = '#ffaa40',
  gradientStopColor = '#9c40ff',
  repeatDelay = 0,
  still = false,
  dashed = false,
}) {
  const id = useId()
  const [pathD, setPathD] = useState('')
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const container = containerRef.current,
      from = fromRef.current,
      to = toRef.current
    if (!container || !from || !to) return
    const update = () => {
      const box = container.getBoundingClientRect(),
        a = from.getBoundingClientRect(),
        b = to.getBoundingClientRect()
      setSize({ width: box.width, height: box.height })
      const startX = a.left - box.left + a.width / 2,
        startY = a.top - box.top + a.height / 2,
        endX = b.left - box.left + b.width / 2,
        endY = b.top - box.top + b.height / 2
      setPathD(
        `M ${startX},${startY} Q ${(startX + endX) / 2},${startY - curvature} ${endX},${endY}`,
      )
    }
    const observer = new ResizeObserver(update)
    for (const element of [container, from, to]) observer.observe(element)
    update()
    return () => observer.disconnect()
  }, [containerRef, fromRef, toRef, curvature])

  return (
    <svg
      aria-hidden="true"
      fill="none"
      width={size.width}
      height={size.height}
      viewBox={`0 0 ${size.width} ${size.height}`}
      className="animated-beam"
    >
      <path
        d={pathD}
        stroke={pathColor}
        strokeWidth={pathWidth}
        strokeOpacity={pathOpacity}
        strokeLinecap="round"
        strokeDasharray={dashed ? '2 7' : undefined}
      />
      {!still && (
        <MotionConfig reducedMotion="never">
          <path d={pathD} strokeWidth={pathWidth} stroke={`url(#${id})`} strokeLinecap="round" />
          <defs>
            <motion.linearGradient
              id={id}
              gradientUnits="userSpaceOnUse"
              initial={{ x1: '0%', x2: '0%', y1: '0%', y2: '0%' }}
              animate={{
                x1: reverse ? ['90%', '-10%'] : ['10%', '110%'],
                x2: reverse ? ['100%', '0%'] : ['0%', '100%'],
                y1: ['0%', '0%'],
                y2: ['0%', '0%'],
              }}
              transition={{
                delay,
                duration,
                ease: 'easeInOut',
                repeat: Infinity,
                repeatDelay,
              }}
            >
              <stop stopColor={gradientStartColor} stopOpacity="0" />
              <stop stopColor={gradientStartColor} />
              <stop offset="32.5%" stopColor={gradientStopColor} />
              <stop offset="100%" stopColor={gradientStopColor} stopOpacity="0" />
            </motion.linearGradient>
          </defs>
        </MotionConfig>
      )}
    </svg>
  )
}
