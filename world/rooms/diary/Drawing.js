'use client'
// A drawing in ink on the page. The lines are kept as points in parts of the field, the ink is made of them anew every time.
import { memo, useRef, useState } from 'react'
import { getStroke } from 'perfect-freehand'
import { LIMITS } from '@/lib/diary/format.mjs'
import { clamp } from '../../engine/math'
import { Button, Icon } from '../../ui/things'
import { useWorld } from '../../ui/context'

export const INK = { ink: '#2b2a3d', blue: '#28589e', rose: '#b2476a', sage: '#3f7a4d' }
export const INK_NAMES = { ink: ['Чернила', 'Ink'], blue: ['Синий', 'Blue'], rose: ['Розовый', 'Rose'], sage: ['Зелёный', 'Green'] }
const [W, H] = [1000, 560]
const NIBS = [[2, 'Тонкое', 'Fine'], [4, 'Среднее', 'Medium'], [7, 'Толстое', 'Bold']]

/** The outline of a line of ink: thinner where the hand was fast. */
function outline(points, width) {
  if (points.length < 2) {
    const [x, y] = [points[0][0] * W, points[0][1] * H]
    const r = width * 0.7
    return `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
  }
  const edge = getStroke(points.map(([x, y]) => [x * W, y * H]), { size: width * 1.75, thinning: 0.55, smoothing: 0.6, streamline: 0.35, simulatePressure: true })
  let d = ''
  for (let i = 0; i < edge.length; i++) {
    const [x, y] = edge[i]
    const [nx, ny] = edge[(i + 1) % edge.length]
    d += `${i ? '' : `M${x.toFixed(1)} ${y.toFixed(1)}`}Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)} ${((y + ny) / 2).toFixed(1)}`
  }
  return `${d}Z`
}
// a finished line never changes, so it is made once
const Stroke = memo(
  ({ points, width, color }) => <path d={outline(points, width)} fill={INK[color] ?? INK.ink} />,
  (a, b) => a.id && a.id === b.id,
)
Stroke.displayName = 'Stroke'

/** pen: { on, color, width }, setPen(change). */
export function Drawing({ strokes, onChange, pen, setPen, editable }) {
  const { t, ask } = useWorld()
  const field = useRef(null)
  const line = useRef(null)
  const [live, setLive] = useState(null)
  const count = strokes.reduce((n, s) => n + s.points.length, 0)
  const full = count >= LIMITS.points || strokes.length >= LIMITS.strokes

  const at = (e) => {
    const box = field.current.getBoundingClientRect()
    return [clamp((e.clientX - box.left) / box.width), clamp((e.clientY - box.top) / box.height)].map((n) => Math.round(n * 1e5) / 1e5)
  }
  const start = (e) => {
    if (!pen.on || e.button || line.current || full) return
    e.preventDefault()
    field.current.setPointerCapture(e.pointerId)
    line.current = { pointer: e.pointerId, points: [at(e)] }
    setLive([...line.current.points])
  }
  const move = (e) => {
    const now = line.current
    if (!now || now.pointer !== e.pointerId) return
    for (const one of e.nativeEvent.getCoalescedEvents?.() ?? [e]) {
      if (now.points.length >= 2000 || count + now.points.length >= LIMITS.points) break
      const p = at(one)
      const last = now.points[now.points.length - 1]
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= 0.001) now.points.push(p)
    }
    setLive([...now.points])
  }
  const end = (e) => {
    const now = line.current
    if (!now || now.pointer !== e.pointerId) return
    line.current = null
    setLive(null)
    onChange([...strokes, { id: crypto.randomUUID(), color: pen.color, width: pen.width, points: now.points }])
  }
  const clear = async () => {
    if (await ask({ title: t('Очистить рисунок?', 'Clear the drawing?'), text: t('Все штрихи на этой странице будут удалены.', 'All strokes on this page will be removed.'), yes: t('Очистить', 'Clear'), danger: true })) onChange([])
  }
  const empty = !strokes.length && !live

  return (
    <section className="ink-field" data-on={pen.on || undefined} data-empty={empty || undefined} aria-label={t('Рисунок', 'Drawing')}>
      <svg
        ref={field}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={t('Рисунок на странице дневника', 'Drawing on the diary page')}
        style={{ '--nib': INK[pen.color] }}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        {strokes.map((s) => (
          <Stroke key={s.id} {...s} />
        ))}
        {live && <Stroke points={live} width={pen.width} color={pen.color} />}
      </svg>
      {empty && !pen.on && (
        <button type="button" className="ink-call" disabled={!editable} onClick={() => setPen({ on: true })}>
          <Icon name="brush" />
          <span>{t('Место для рисунка', 'A little room to draw')}</span>
          <small>{t('Пара линий иногда говорит больше слов', 'Sometimes a few lines say it all')}</small>
        </button>
      )}
      {!empty && !pen.on && editable && <Button tone="quiet" icon="brush" className="ink-more" label={t('Рисовать', 'Draw')} onClick={() => setPen({ on: true })} />}
      {pen.on && (
        <div className="ink-tools">
          <span role="radiogroup" aria-label={t('Цвет пера', 'Pen colour')}>
            {Object.keys(INK).map((c) => (
              <button key={c} type="button" role="radio" aria-checked={pen.color === c} className="ink-drop" style={{ '--own': INK[c] }} aria-label={t(...INK_NAMES[c])} title={t(...INK_NAMES[c])} onClick={() => setPen({ color: c })} />
            ))}
          </span>
          <span role="radiogroup" aria-label={t('Толщина пера', 'Pen width')}>
            {NIBS.map(([n, ru, en]) => (
              <button key={n} type="button" role="radio" aria-checked={pen.width === n} className="ink-nib" aria-label={t(ru, en)} title={t(ru, en)} onClick={() => setPen({ width: n })}>
                <i style={{ height: n + 1, background: INK[pen.color] }} />
              </button>
            ))}
          </span>
          <Button tone="quiet" icon="undo" label={t('Отменить штрих', 'Undo stroke')} disabled={!strokes.length} onClick={() => onChange(strokes.slice(0, -1))} />
          <Button tone="quiet" icon="trash" label={t('Очистить рисунок', 'Clear drawing')} disabled={!strokes.length} onClick={clear} />
          <Button tone="quiet" icon="check" label={t('Готово', 'Done')} onClick={() => setPen({ on: false })} />
        </div>
      )}
      {full && pen.on && <p role="status">{t('Лист заполнен. Отмените несколько штрихов, чтобы продолжить.', 'The drawing is full. Undo some strokes to continue.')}</p>}
    </section>
  )
}
