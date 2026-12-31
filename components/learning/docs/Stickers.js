'use client'
// Stickers on the sheet, like notes stuck into a notebook: coloured notes you can write on,
// and stamps (emoji). Free position: x is a share of the sheet width (so it survives a
// narrower screen), y is pixels from the top of the sheet. Drag by the tape strip.
import { useEffect, useRef, useState } from 'react'
import { STICKER_COLORS } from '@/lib/learning-docs/format.mjs'

export const STAMPS = [
  '⭐',
  '❗',
  '❓',
  '✅',
  '❌',
  '💡',
  '📌',
  '🔥',
  '👍',
  '🎯',
  '⚠️',
  '🧠',
  '📝',
  '🏆',
  '❤️',
  '😊',
]
export const newStickerId = () =>
  's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

function Note({ s, editable, onChange, onRemove, onDrag, t }) {
  const area = useRef(null)
  const [text, setText] = useState(s.text)
  useEffect(() => setText(s.text), [s.text])
  useEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }, [text, s.w])
  return (
    <div
      className={`doc-sticker note ${s.color}`}
      style={{
        // never past the right edge, even on a narrow screen
        left: `min(${s.x * 100}%, calc(100% - ${s.w}px))`,
        top: s.y,
        width: s.w,
        '--rot': s.rot + 'deg',
      }}
      data-sticker={s.id}
    >
      <div
        className="doc-sticker-tape"
        onPointerDown={editable ? (e) => onDrag(e, s, 'move') : undefined}
        title={editable ? t('Перетащить', 'Drag') : undefined}
      >
        {editable && (
          <span className="doc-sticker-tools" onPointerDown={(e) => e.stopPropagation()}>
            {STICKER_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`dot ${c} ${s.color === c ? 'on' : ''}`}
                aria-label={t('Цвет стикера', 'Sticker colour') + ' ' + c}
                onClick={() => onChange({ ...s, color: c })}
              />
            ))}
            <button
              type="button"
              className="x"
              aria-label={t('Убрать стикер', 'Remove sticker')}
              onClick={() => onRemove(s)}
            >
              ×
            </button>
          </span>
        )}
      </div>
      <textarea
        ref={area}
        value={text}
        readOnly={!editable}
        maxLength={600}
        rows={2}
        placeholder={t('Заметка…', 'Note…')}
        aria-label={t('Текст стикера', 'Sticker text')}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== s.text && onChange({ ...s, text })}
      />
      {editable && (
        <span
          className="doc-sticker-resize"
          aria-hidden="true"
          onPointerDown={(e) => onDrag(e, s, 'resize')}
        />
      )}
    </div>
  )
}

function Stamp({ s, editable, onChange, onRemove, onDrag, t }) {
  return (
    <div
      className="doc-sticker stamp"
      style={{
        left: `min(${s.x * 100}%, calc(100% - ${s.size}px))`,
        top: s.y,
        fontSize: s.size,
        '--rot': s.rot + 'deg',
      }}
      onPointerDown={editable ? (e) => onDrag(e, s, 'move') : undefined}
      data-sticker={s.id}
    >
      <span aria-hidden="true">{s.emoji}</span>
      {editable && (
        <span className="doc-stamp-tools" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            aria-label={t('Меньше', 'Smaller')}
            onClick={() => onChange({ ...s, size: Math.max(24, s.size - 12) })}
          >
            −
          </button>
          <button
            type="button"
            aria-label={t('Больше', 'Bigger')}
            onClick={() => onChange({ ...s, size: Math.min(160, s.size + 12) })}
          >
            +
          </button>
          <button type="button" aria-label={t('Убрать', 'Remove')} onClick={() => onRemove(s)}>
            ×
          </button>
        </span>
      )}
    </div>
  )
}

export default function Stickers({ stickers, editable, onChange, sheetRef, t }) {
  const [live, setLive] = useState(null) // the sticker being dragged, drawn from local state

  function drag(event, sticker, mode) {
    if (event.button !== 0) return
    event.preventDefault()
    const sheet = sheetRef.current
    if (!sheet) return
    // on the monitor of the 3D room the sheet is drawn smaller than it is: everything here is in its own pixels
    const { offsetWidth: width, offsetHeight: height } = sheet,
      scale = sheet.getBoundingClientRect().width / width || 1
    const start = { x: event.clientX, y: event.clientY }
    const target = event.currentTarget
    target.setPointerCapture?.(event.pointerId)
    let current = sticker
    const move = (e) => {
      const dx = (e.clientX - start.x) / scale,
        dy = (e.clientY - start.y) / scale
      if (mode === 'move') {
        const maxX = sticker.kind === 'note' ? 1 - Math.min(sticker.w, width) / width : 0.97
        current = {
          ...sticker,
          x: Math.min(Math.max(0, sticker.x + dx / width), Math.max(0, maxX)),
          y: Math.max(0, Math.min(height - 20, sticker.y + dy)),
        }
      } else current = { ...sticker, w: Math.round(Math.min(420, Math.max(120, sticker.w + dx))) }
      setLive(current)
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
      setLive(null)
      if (current !== sticker) onChange(stickers.map((s) => (s.id === sticker.id ? current : s)))
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }
  const update = (next) => onChange(stickers.map((s) => (s.id === next.id ? next : s)))
  const remove = (gone) => onChange(stickers.filter((s) => s.id !== gone.id))

  return (
    <div className="doc-stickers">
      {stickers.map((raw) => {
        const s = live?.id === raw.id ? live : raw
        const props = { s, editable, onChange: update, onRemove: remove, onDrag: drag, t }
        return s.kind === 'stamp' ? <Stamp key={s.id} {...props} /> : <Note key={s.id} {...props} />
      })}
    </div>
  )
}
