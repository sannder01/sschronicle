'use client'
// A drawing in ink on the page. The lines are kept as points in parts of the field, the ink is made
// of them anew every time. A mouse or a pen draws at once; a finger first asks for the pen, because
// it also turns the pages.
import { memo, useEffect, useRef, useState } from 'react'
import { getStroke } from 'perfect-freehand'
import { LIMITS } from '@/lib/diary/format.mjs'

export const INK = { ink: '#23263a', blue: '#234f9a', rose: '#b03a63', sage: '#2f7347' }
export const INK_NAMES = {
  ink: ['Чернила', 'Ink'],
  blue: ['Синий', 'Blue'],
  rose: ['Розовый', 'Rose'],
  sage: ['Зелёный', 'Green'],
}
export const NIBS = [
  [2, 'Тонкое перо', 'Fine nib'],
  [4, 'Среднее перо', 'Medium nib'],
  [7, 'Толстое перо', 'Bold nib'],
]
const [W, H] = [1000, 560],
  clamp = (n) => Math.max(0, Math.min(1, n)),
  near = (n) => n.toFixed(1)

/** The outline of a line of ink: thinner where the hand was fast. */
function outline(points, width) {
  if (points.length < 2) {
    const [x, y, r] = [points[0][0] * W, points[0][1] * H, width * 0.7]
    return `M${near(x - r)} ${near(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
  }
  const edge = getStroke(
    points.map(([x, y]) => [x * W, y * H]),
    {
      size: width * 1.75,
      thinning: 0.55,
      smoothing: 0.6,
      streamline: 0.35,
      simulatePressure: true,
    },
  )
  return (
    edge
      .map(([x, y], i) => {
        const [nx, ny] = edge[(i + 1) % edge.length]
        return `${i ? '' : `M${near(x)} ${near(y)}`}Q${near(x)} ${near(y)} ${near((x + nx) / 2)} ${near((y + ny) / 2)}`
      })
      .join('') + 'Z'
  )
}
// a finished line never changes, so it is made once
const Stroke = memo(
  ({ points, width, color }) => <path d={outline(points, width)} fill={INK[color] ?? INK.ink} />,
  (a, b) => a.id && a.id === b.id,
)
Stroke.displayName = 'Stroke'

export const isFull = (strokes) =>
  strokes.length >= LIMITS.strokes ||
  strokes.reduce((n, stroke) => n + stroke.points.length, 0) >= LIMITS.points

/**
 * `pen`: `{ on, color, width }`. `spot(event)` tells where the event is on the flat page, in pixels.
 * `finish.current()` ends the line that is being drawn: the page is about to turn.
 */
export function Drawing({ strokes, onChange, finish, pen, setPen, spot, t }) {
  const field = useRef(null),
    line = useRef(null),
    [live, setLive] = useState(null),
    still = !onChange,
    count = strokes.reduce((n, stroke) => n + stroke.points.length, 0)

  const at = (event) => {
    const box = field.current,
      [x, y] = spot(event, box)
    return [clamp(x / box.clientWidth), clamp(y / box.clientHeight)].map(
      (n) => Math.round(n * 1e5) / 1e5,
    )
  }
  const start = (event) => {
    if (still || event.button || line.current || isFull(strokes)) return
    if (!pen.on) {
      if (event.pointerType === 'touch') return // a tap takes the pen, a swipe turns the page
      setPen({ on: true })
    }
    event.preventDefault()
    event.stopPropagation()
    document.activeElement?.blur?.()
    field.current.setPointerCapture(event.pointerId)
    line.current = { pointer: event.pointerId, points: [at(event)] }
    setLive([...line.current.points])
  }
  const move = (event) => {
    const now = line.current
    if (!now || now.pointer !== event.pointerId) return
    for (const one of event.nativeEvent.getCoalescedEvents?.() ?? [event]) {
      if (now.points.length >= 2000 || count + now.points.length >= LIMITS.points) break
      const p = at(one),
        last = now.points.at(-1)
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= 0.001) now.points.push(p)
    }
    setLive([...now.points])
  }
  const done = () => {
    const now = line.current
    if (!now) return
    line.current = null
    setLive(null)
    onChange?.([
      ...strokes,
      { id: crypto.randomUUID(), color: pen.color, width: pen.width, points: now.points },
    ])
  }
  const end = (event) => line.current?.pointer === event.pointerId && done()
  useEffect(() => {
    if (finish) finish.current = done
  })
  const empty = !strokes.length && !live
  return (
    <section
      ref={field}
      className="diary-drawing"
      data-on={(!still && pen.on) || undefined}
      aria-label={t('Рисунок', 'Drawing')}
      onClick={() => !still && !pen.on && setPen({ on: true })}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={t('Рисунок на странице дневника', 'Drawing on the diary page')}
      >
        {strokes.map((stroke) => (
          <Stroke key={stroke.id} {...stroke} />
        ))}
        {live && <Stroke points={live} width={pen.width} color={pen.color} />}
      </svg>
      {!still && !pen.on && (
        <button type="button" data-live="" data-empty={empty || undefined}>
          {empty ? t('Место для рисунка', 'Room for a drawing') : t('Рисовать', 'Draw')}
        </button>
      )}
    </section>
  )
}
