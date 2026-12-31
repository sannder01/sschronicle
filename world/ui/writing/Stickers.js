'use client'
// Scraps of paper and stamps stuck on a sheet. x is a share of the width of the sheet, y is pixels from its top.
import { useEffect, useRef, useState } from 'react'
import { STICKER_COLORS } from '@/lib/learning-docs/format.mjs'
import { clamp } from '../../engine/math'
import { sound } from '../sound'
import { Icon } from '../things'
import { useWorld } from '../context'

export const STAMPS = ['⭐', '❗', '❓', '✅', '❌', '💡', '📌', '🔥', '👍', '🎯', '⚠️', '🧠', '📝', '🏆', '❤️', '😊']
export const SCRAPS = { yellow: '#f5dd85', pink: '#efbdb8', blue: '#b9d5e2', green: '#c6d8a4', purple: '#d3c2e2', orange: '#f2c28d' }
const NAMES = { yellow: ['Жёлтый', 'Yellow'], pink: ['Розовый', 'Pink'], blue: ['Голубой', 'Blue'], green: ['Зелёный', 'Green'], purple: ['Сиреневый', 'Lilac'], orange: ['Оранжевый', 'Orange'] }
export const MAX_STICKERS = 40

const id = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
/**
 * A new one in the part of the sheet that is seen, on a free place if there is one.
 * sheet: the element stickers lie on. emoji: makes it a stamp. list: what already lies there.
 */
export function newSticker(sheet, emoji, list = []) {
  const scroller = sheet?.closest('[data-scroll]')
  const wide = sheet?.clientWidth || 500
  const top = scroller ? scroller.scrollTop + scroller.clientHeight * 0.24 : 60
  const low = Math.max(30, (sheet?.offsetHeight ?? 600) - 140)
  const box = (s) => (s.kind === 'stamp' ? [s.x * wide, s.y, s.size, s.size] : [Math.min(s.x * wide, wide - s.w), s.y, s.w, 120])
  const taken = list.map(box)
  const shift = (Math.random() - 0.5) * 0.04
  const one = emoji
    ? { id: id(), kind: 'stamp', emoji, x: 0.82 + shift, y: clamp(top, 30, low), rot: Math.random() * 16 - 8, size: 52 }
    : { id: id(), kind: 'note', x: 0.56 + shift, y: clamp(top, 30, low), rot: Math.random() * 5 - 2.5, w: 210, color: 'yellow', text: '' }
  for (let i = 0; i < 12; i++) {
    const [x, y, w, h] = box(one)
    if (!taken.some(([a, b, c, d]) => x < a + c && a < x + w && y < b + d + 26 && b < y + h + 8)) break
    if (one.y + 64 > low) break
    one.y += 64
  }
  return one
}
/** How low the sheet must go for every sticker to lie on it. */
export const stickersEnd = (list) => Math.max(0, ...list.map((s) => s.y + (s.kind === 'stamp' ? s.size : 220))) + (list.length ? 40 : 0)

export function Stickers({ list, onChange, editable = true, sheet, scale = 1, fresh }) {
  const [live, setLive] = useState(null)
  const put = (next) => onChange(list.map((s) => (s.id === next.id ? next : s)))
  const drop = (one) => {
    sound.play('paper')
    onChange(list.filter((s) => s.id !== one.id))
  }
  const limit = (s) => {
    const width = sheet.current.clientWidth
    return { ...s, x: clamp(s.x, 0, s.kind === 'note' ? Math.max(0, 1 - Math.min(s.w * scale, width) / width) : 0.97), y: clamp(s.y, 0, sheet.current.offsetHeight - 20) }
  }
  const drag = (s, size) => (event) => {
    if (event.button || !editable) return
    event.preventDefault()
    const handle = event.currentTarget
    handle.focus?.({ preventScroll: true })
    const box = sheet.current.getBoundingClientRect()
    const start = [event.clientX, event.clientY]
    let now = s
    handle.setPointerCapture(event.pointerId)
    const move = (e) => {
      const [dx, dy] = [e.clientX - start[0], e.clientY - start[1]]
      now = size ? { ...s, w: Math.round(clamp(s.w + dx / scale, 120, 420)) } : limit({ ...s, x: s.x + dx / box.width, y: s.y + dy })
      setLive(now)
    }
    const end = () => {
      handle.removeEventListener('pointermove', move)
      for (const name of ['pointerup', 'pointercancel']) handle.removeEventListener(name, end)
      setLive(null)
      if (now !== s) put(now)
    }
    handle.addEventListener('pointermove', move)
    for (const name of ['pointerup', 'pointercancel']) handle.addEventListener(name, end)
  }
  /** Arrows move what a mouse drags. */
  const keys = (s) => (event) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (event.key === 'Delete') return drop(s)
    if (!step) return
    event.preventDefault()
    const by = event.shiftKey ? 40 : 10
    put(limit({ ...s, x: s.x + (step[0] * by) / sheet.current.clientWidth, y: s.y + step[1] * by }))
  }
  return (
    <div className="stickers">
      {list.map((raw) => {
        const s = live?.id === raw.id ? live : raw
        const One = s.kind === 'stamp' ? Stamp : Note
        return <One key={s.id} s={s} scale={scale} editable={editable} fresh={fresh === s.id} put={put} drop={drop} drag={drag} keys={keys} />
      })}
    </div>
  )
}

function Note({ s, scale, editable, fresh, put, drop, drag, keys }) {
  const { t } = useWorld()
  const area = useRef(null)
  const [text, setText] = useState(s.text)
  useEffect(() => setText(s.text), [s.text])
  useEffect(() => {
    const e = area.current
    e.style.height = 'auto'
    e.style.height = `${e.scrollHeight}px`
  }, [text, s.w, scale])
  useEffect(() => {
    if (fresh) area.current.focus({ preventScroll: true })
  }, [fresh])
  const w = s.w * scale
  return (
    <div className="scrap" data-sticker={s.id} style={{ left: `min(${s.x * 100}%, calc(100% - ${w}px))`, top: s.y, width: w, '--rot': `${s.rot}deg`, '--own': SCRAPS[s.color] }}>
      {editable && (
        <span className="scrap-tape" role="button" tabIndex={0} aria-label={t('Перетащить', 'Drag')} onPointerDown={drag(s)} onKeyDown={keys(s)}>
          <span className="scrap-tools" onPointerDown={(e) => e.stopPropagation()}>
            {STICKER_COLORS.map((c) => (
              <button key={c} type="button" style={{ '--own': SCRAPS[c] }} aria-pressed={s.color === c} aria-label={`${t('Цвет записки', 'Note colour')}: ${t(...NAMES[c])}`} onClick={() => put({ ...s, color: c })} />
            ))}
            <button type="button" className="scrap-x" aria-label={t('Убрать записку', 'Remove note')} onClick={() => drop(s)}>
              <Icon name="close" />
            </button>
          </span>
        </span>
      )}
      <textarea
        ref={area}
        value={text}
        readOnly={!editable}
        maxLength={600}
        rows={2}
        placeholder={t('Заметка…', 'Note…')}
        aria-label={t('Текст записки', 'Note text')}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== s.text && put({ ...s, text })}
      />
      {editable && <span className="scrap-corner" aria-hidden="true" onPointerDown={drag(s, true)} />}
    </div>
  )
}

function Stamp({ s, scale, editable, put, drop, drag, keys }) {
  const { t } = useWorld()
  const size = s.size * scale
  return (
    <div className="stamp" data-sticker={s.id} style={{ left: `min(${s.x * 100}%, calc(100% - ${size}px))`, top: s.y, fontSize: size, '--rot': `${s.rot}deg` }}>
      <span role={editable ? 'button' : undefined} tabIndex={editable ? 0 : undefined} aria-label={`${t('Наклейка', 'Stamp')} ${s.emoji}`} onPointerDown={drag(s)} onKeyDown={editable ? keys(s) : undefined}>
        {s.emoji}
      </span>
      {editable && (
        <span className="scrap-tools">
          <button type="button" aria-label={t('Меньше', 'Smaller')} onClick={() => put({ ...s, size: Math.max(24, s.size - 12) })}>
            <Icon name="minus" />
          </button>
          <button type="button" aria-label={t('Больше', 'Bigger')} onClick={() => put({ ...s, size: Math.min(160, s.size + 12) })}>
            <Icon name="plus" />
          </button>
          <button type="button" aria-label={t('Убрать', 'Remove')} onClick={() => drop(s)}>
            <Icon name="close" />
          </button>
        </span>
      )}
    </div>
  )
}
