'use client'
import { memo, useId, useMemo } from 'react'
import { hash, random } from '../engine/math'

const polar = (r, a) => [r * Math.cos(a), r * Math.sin(a)]
const round = (n) => Math.round(n * 100) / 100

/** A made-up letter: two or three strokes in a 10 by 16 box, as an SVG path. next: random() of the engine. */
export function rune(next) {
  const dots = [[1, 0], [9, 0], [1, 8], [9, 8], [1, 16], [9, 16], [5, 4], [5, 12]]
  const stem = next() < 0.6 ? 'M1 0V16' : 'M5 0V16'
  let path = stem
  for (let i = 0, n = 1 + Math.floor(next() * 2.4); i < n; i++) {
    const [a, b] = [dots[Math.floor(next() * dots.length)], dots[Math.floor(next() * dots.length)]]
    if (a !== b) path += `M${a}L${b}`
  }
  return path + (next() < 0.25 ? 'M5 6m-2.400 0a2.400 2.400 0 1 0 4.800 0a2.400 2.400 0 1 0 -4.800 0' : '')
}

/**
 * A magic circle: rings, ticks, runes, a star. Radius 1 is the outer ring. It takes the colour of the text.
 * star: how many points, runes: how many letters, turn: seconds for a turn of the outer ring (0: still).
 */
export const Circle = memo(function Circle({ seed = 'chronicle', star = 6, runes = 28, turn = 90, size, className, children }) {
  const id = useId()
  const parts = useMemo(() => {
    const next = random(hash(seed))
    const letters = Array.from({ length: runes }, (_, i) => ({ d: rune(next), a: (i / runes) * 360 }))
    const points = Array.from({ length: star }, (_, i) => polar(0.66, (i / star) * Math.PI * 2 - Math.PI / 2))
    const step = star > 6 ? 3 : 2
    const lines = points.map((p, i) => `M${p.map(round)}L${points[(i + step) % star].map(round)}`).join('')
    const small = points.map(([x, y]) => [round(x), round(y)])
    return { letters, lines, small }
  }, [seed, star, runes])
  const spin = (s) => (turn ? { animation: `magic-turn ${Math.abs(s)}s linear infinite ${s < 0 ? 'reverse' : ''}` } : undefined)
  return (
    <svg className={['circle', className].filter(Boolean).join(' ')} viewBox="-1.06 -1.06 2.12 2.12" width={size} height={size} aria-hidden="true" id={id}>
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <circle r="1" strokeWidth=".012" />
        <circle r=".975" strokeWidth=".004" />
        <circle r=".8" strokeWidth=".008" />
        <g style={spin(turn)}>
          {parts.letters.map(({ d, a }, i) => (
            <path key={i} d={d} strokeWidth="1.5" transform={`rotate(${a}) translate(-.032 -.94) scale(.0064)`} />
          ))}
        </g>
        <g style={spin(-turn * 1.4)}>
          <circle r=".66" strokeWidth=".005" />
          <path d={parts.lines} strokeWidth=".006" />
          {parts.small.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r=".055" strokeWidth=".007" />
          ))}
        </g>
        <g style={spin(turn * 0.6)}>
          <circle r=".34" strokeWidth=".007" />
          <circle r=".73" strokeWidth=".016" strokeDasharray=".01 .05" />
        </g>
        {children}
      </g>
    </svg>
  )
})
