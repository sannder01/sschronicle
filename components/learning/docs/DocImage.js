'use client'
// Image node for documents: width in percent of the page (so it scales with the screen),
// alignment left / centre / right (left and right let text flow around, like Word),
// drag handles on both sides to resize, and a small toolbar when selected.
import { useRef, useState } from 'react'
import Image from '@tiptap/extension-image'
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'

function percentFrom(el) {
  const raw = el.getAttribute('data-width') || el.style.width || ''
  const n = parseFloat(raw)
  if (!Number.isFinite(n)) return null
  return raw.includes('%') || el.hasAttribute('data-width')
    ? Math.min(100, Math.max(10, Math.round(n)))
    : null
}

function ImageView({ node, updateAttributes, deleteNode, selected, editor }) {
  const { src, alt, width, align } = node.attrs
  const figure = useRef(null)
  const [live, setLive] = useState(null)
  const editable = editor.isEditable
  const shown = live ?? width

  function startResize(event, side) {
    event.preventDefault()
    event.stopPropagation()
    const box = figure.current
    const page = box?.closest('.ProseMirror')
    if (!box || !page) return
    const pageWidth = page.getBoundingClientRect().width
    const startWidth = box.getBoundingClientRect().width
    const startX = event.clientX
    const factor = align === 'center' ? 2 : 1
    const target = event.currentTarget
    target.setPointerCapture?.(event.pointerId)
    let pct = (startWidth / pageWidth) * 100
    const move = (e) => {
      const dx = (e.clientX - startX) * (side === 'right' ? 1 : -1) * factor
      pct = Math.min(100, Math.max(10, ((startWidth + dx) / pageWidth) * 100))
      setLive(Math.round(pct))
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
      setLive(null)
      updateAttributes({ width: Math.round(pct) })
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }

  const floating = align !== 'center' && (shown ?? 100) <= 70
  return (
    <NodeViewWrapper
      className={`doc-image align-${align} ${floating ? 'floating' : ''} ${selected ? 'selected' : ''}`}
      style={{ width: shown ? shown + '%' : undefined }}
      data-drag-handle=""
    >
      <figure ref={figure}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL stored in the document */}
        <img src={src} alt={alt || ''} draggable={false} />
        {editable && selected && (
          <>
            <span
              className="doc-image-handle left"
              role="slider"
              aria-label="Ширина картинки / Image width"
              aria-valuenow={shown || 100}
              aria-valuemin={10}
              aria-valuemax={100}
              onPointerDown={(e) => startResize(e, 'left')}
            />
            <span
              className="doc-image-handle right"
              aria-hidden="true"
              onPointerDown={(e) => startResize(e, 'right')}
            />
            {live != null && <span className="doc-image-size">{live}%</span>}
            <div
              className="doc-image-bar"
              contentEditable={false}
              onMouseDown={(e) => e.preventDefault()}
            >
              {[
                ['left', 'Слева, текст обтекает', 'M3 5h8v8H3zM14 6h7M14 10h7M3 17h18M3 21h18'],
                ['center', 'По центру', 'M7 4h10v10H7zM3 18h18M6 21h12'],
                ['right', 'Справа, текст обтекает', 'M13 5h8v8h-8zM3 6h7M3 10h7M3 17h18M3 21h18'],
              ].map(([value, label, d]) => (
                <button
                  key={value}
                  type="button"
                  className={align === value ? 'active' : ''}
                  title={label}
                  aria-label={label}
                  aria-pressed={align === value}
                  onClick={() =>
                    updateAttributes({
                      align: value,
                      ...(value !== 'center' && (!width || width > 70) ? { width: 45 } : {}),
                    })
                  }
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d={d} />
                  </svg>
                </button>
              ))}
              <span className="doc-image-sep" />
              {[25, 50, 75, 100].map((p) => (
                <button
                  key={p}
                  type="button"
                  className={width === p ? 'active' : ''}
                  onClick={() => updateAttributes({ width: p })}
                >
                  {p}%
                </button>
              ))}
              <span className="doc-image-sep" />
              <button
                type="button"
                title="Удалить картинку"
                aria-label="Удалить картинку"
                onClick={() => deleteNode()}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                >
                  <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
                </svg>
              </button>
            </div>
          </>
        )}
      </figure>
    </NodeViewWrapper>
  )
}

export const DocImage = Image.extend({
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: null },
      width: {
        default: null,
        parseHTML: percentFrom,
        renderHTML: (a) => (a.width ? { 'data-width': a.width, style: `width:${a.width}%` } : {}),
      },
      align: {
        default: 'center',
        parseHTML: (el) => {
          const v = el.getAttribute('data-align')
          return ['left', 'center', 'right'].includes(v) ? v : 'center'
        },
        renderHTML: (a) => ({ 'data-align': a.align }),
      },
    }
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView)
  },
}).configure({ allowBase64: true, inline: false })
