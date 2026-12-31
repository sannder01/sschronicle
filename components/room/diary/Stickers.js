'use client'
// Notes and stamps stuck on the page of words. As everywhere on the site, x is a share of the width
// of the sheet and y is pixels from its top; the sheet they are measured by is WIDE pixels wide.
import { useEffect, useRef, useState } from 'react'
import Icon from '@/components/Icon'
import { STICKER_COLORS } from '@/lib/learning-docs/format.mjs'

export const WIDE = 720
const COLOR_NAMES = {
    yellow: ['Жёлтый', 'Yellow'],
    pink: ['Розовый', 'Pink'],
    blue: ['Голубой', 'Blue'],
    green: ['Зелёный', 'Green'],
    purple: ['Сиреневый', 'Lilac'],
    orange: ['Оранжевый', 'Orange'],
  },
  clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  sizeOf = (one) => (one.kind === 'stamp' ? [one.size, one.size] : [one.w, 120])

/**
 * A new one where the page is seen now, on a free place if there is one. `top` and `end` are that
 * part of the sheet and `wide` its width, all in the pixels of the screen.
 */
export function newSticker({ emoji, list, top, end, wide }) {
  const k = WIDE / wide,
    id = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    one = emoji
      ? {
          id,
          kind: 'stamp',
          emoji,
          x: 0.82,
          y: 0,
          rot: Math.round(Math.random() * 16 - 8),
          size: 52,
        }
      : {
          id,
          kind: 'note',
          x: 0.62,
          y: 0,
          rot: Math.round(Math.random() * 50 - 25) / 10,
          w: 210,
          color: 'yellow',
          text: '',
        },
    [w, h] = sizeOf(one),
    taken = list.map((s) => [Math.min(s.x * WIDE, WIDE - sizeOf(s)[0]), s.y, ...sizeOf(s)])
  one.y = Math.round((top + (end - top) * 0.2) * k)
  for (let i = 0; i < 12; i++) {
    const free = !taken.some(
      ([x, y, a, b]) =>
        one.x * WIDE < x + a && x < one.x * WIDE + w && one.y < y + b + 20 && y < one.y + h + 8,
    )
    if (free || one.y + 60 + h > end * k) break
    one.y += 60
  }
  return one
}

/** How low the sheet must go, in its own measure, for every sticker to lie on it. */
export const stickersEnd = (list) =>
  list.length ? Math.max(...list.map((s) => s.y + (s.kind === 'stamp' ? s.size : 200))) + 30 : 0

export function Stickers({ list, wide, onChange, spot, fresh, t }) {
  const sheet = useRef(null),
    [live, setLive] = useState(null), // the one that is being dragged
    latest = useRef(list), // two changes may come one after another, before the page is drawn again
    k = wide / WIDE,
    still = !onChange,
    change = (next) => onChange((latest.current = next)),
    // only what has changed: the words of a note may have come while it was dragged
    put = (id, part) => change(latest.current.map((s) => (s.id === id ? { ...s, ...part } : s))),
    drop = (id) => change(latest.current.filter((s) => s.id !== id)),
    keep = (s, x, y) => ({
      x: clamp(x, 0, Math.max(0, 1 - sizeOf(s)[0] / WIDE)),
      y: Math.round(clamp(y, 0, sheet.current.clientHeight / k - 24)),
    })
  latest.current = list
  const drag = (s, wider) => (event) => {
    if (event.button || still) return
    event.preventDefault()
    event.stopPropagation()
    const handle = event.currentTarget,
      from = spot(event, sheet.current)
    let part = null
    handle.focus?.({ preventScroll: true })
    handle.setPointerCapture(event.pointerId)
    const move = (e) => {
        const to = spot(e, sheet.current),
          [dx, dy] = [(to[0] - from[0]) / k, (to[1] - from[1]) / k]
        part = wider
          ? { w: Math.round(clamp(s.w + dx, 120, 420)) }
          : keep(s, s.x + dx / WIDE, s.y + dy)
        setLive({ id: s.id, part })
      },
      end = () => {
        handle.removeEventListener('pointermove', move)
        for (const name of ['pointerup', 'pointercancel']) handle.removeEventListener(name, end)
        setLive(null)
        if (part) put(s.id, part)
      }
    handle.addEventListener('pointermove', move)
    for (const name of ['pointerup', 'pointercancel']) handle.addEventListener(name, end)
  }
  /** Arrows move what a mouse drags. */
  const keys = (s) => (event) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
        event.key
      ],
      by = event.shiftKey ? 40 : 10
    if (event.key === 'Delete') return drop(s.id)
    if (!step) return
    event.preventDefault()
    event.stopPropagation()
    put(s.id, keep(s, s.x + (step[0] * by) / WIDE, s.y + step[1] * by))
  }
  return (
    <div className="diary-stickers" ref={sheet}>
      {list.map((raw) => {
        const s = live?.id === raw.id ? { ...raw, ...live.part } : raw,
          One = s.kind === 'stamp' ? Stamp : Note
        return (
          <One key={s.id} {...{ s, k, still, put, drop, drag, keys, t }} fresh={fresh === s.id} />
        )
      })}
    </div>
  )
}

/** Its tools are wider than it is: near the right edge of the sheet they go to the left. */
const atEnd = (s) => s.x + sizeOf(s)[0] / WIDE / 2 > 0.5
const place = (s, k) => {
  const [w] = sizeOf(s)
  return {
    // on a phone a note is not narrower than its words
    '--own-width': s.kind === 'stamp' ? `${w * k}px` : `max(${w * k}px, 6.4em)`,
    left: `min(${s.x * 100}%, calc(100% - var(--own-width)))`,
    top: s.y * k,
    rotate: `${s.rot}deg`,
  }
}

function Note({ s, k, still, fresh, put, drop, drag, keys, t }) {
  const area = useRef(null),
    { text } = s
  useEffect(() => {
    const one = area.current
    one.style.height = 'auto'
    one.style.height = `${one.scrollHeight}px`
  }, [text, s.w, k])
  useEffect(() => {
    if (fresh) area.current.focus({ preventScroll: true })
  }, [fresh])
  return (
    <div className="diary-note" data-color={s.color} data-tilt={s.rot} style={place(s, k)}>
      {!still && (
        <div className="diary-note-tools" data-live="" data-end={atEnd(s) || undefined}>
          <span
            role="button"
            tabIndex={0}
            className="diary-grip"
            aria-label={t('Перетащить записку', 'Drag the note')}
            onPointerDown={drag(s)}
            onKeyDown={keys(s)}
          />
          {STICKER_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              className="diary-dot"
              data-color={color}
              aria-pressed={s.color === color}
              aria-label={`${t('Цвет записки', 'Note colour')}: ${t(...COLOR_NAMES[color])}`}
              onClick={() => put(s.id, { color })}
            />
          ))}
          <button
            type="button"
            className="diary-off"
            aria-label={t('Убрать записку', 'Remove the note')}
            onClick={() => drop(s.id)}
          >
            <Icon name="close" size={12} />
          </button>
        </div>
      )}
      <textarea
        ref={area}
        value={text}
        readOnly={still}
        tabIndex={still ? -1 : undefined}
        maxLength={600}
        rows={2}
        spellCheck={false}
        placeholder={t('Заметка…', 'Note…')}
        aria-label={t('Текст записки', 'Note text')}
        onChange={(event) => put(s.id, { text: event.target.value })}
      />
      {!still && (
        <span
          className="diary-widen"
          data-live=""
          aria-hidden="true"
          onPointerDown={drag(s, true)}
        />
      )}
    </div>
  )
}

function Stamp({ s, k, still, put, drop, drag, keys, t }) {
  return (
    <div className="diary-stamp" data-tilt={s.rot} style={{ ...place(s, k), fontSize: s.size * k }}>
      <span
        role={still ? undefined : 'button'}
        tabIndex={still ? undefined : 0}
        aria-label={`${t('Наклейка', 'Stamp')} ${s.emoji}`}
        onPointerDown={drag(s)}
        onKeyDown={still ? undefined : keys(s)}
      >
        {s.emoji}
      </span>
      {!still && (
        <div className="diary-stamp-tools" data-live="" data-end={atEnd(s) || undefined}>
          {[
            ['minus', t('Меньше', 'Smaller'), () => put(s.id, { size: Math.max(24, s.size - 12) })],
            ['plus', t('Больше', 'Bigger'), () => put(s.id, { size: Math.min(160, s.size + 12) })],
            ['close', t('Убрать', 'Remove'), () => drop(s.id)],
          ].map(([icon, label, run]) => (
            <button key={icon} type="button" className="diary-off" aria-label={label} onClick={run}>
              <Icon name={icon} size={12} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
