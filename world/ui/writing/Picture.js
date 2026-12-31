'use client'
// A picture glued into the text. Its width is a share of the sheet, from the side the text flows around it.
import { useEffect, useRef, useState } from 'react'
import Image from '@tiptap/extension-image'
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import { clamp } from '../../engine/math'
import { Icon } from '../things'
import { useWorld } from '../context'

const percent = (element) => {
  const raw = element.getAttribute('data-width') || element.style.width || ''
  const n = parseFloat(raw)
  return Number.isFinite(n) && (raw.includes('%') || element.hasAttribute('data-width')) ? clamp(Math.round(n), 10, 100) : null
}

/** What is left to a whole number of lines under a picture of this height. */
export const wholeLines = (h, line) => Math.ceil((h + 8) / line) * line - h

function View({ node, updateAttributes, deleteNode, selected, editor }) {
  const { t } = useWorld()
  const { src, alt, width, align } = node.attrs
  const box = useRef(null)
  const [live, setLive] = useState(null)
  const [rest, setRest] = useState(0)
  const shown = live ?? width
  const active = editor.isEditable && selected

  // whatever its height is, the text under it goes on along the lines of the sheet
  useEffect(() => {
    const figure = box.current
    const read = () => {
      const line = parseFloat(getComputedStyle(figure).lineHeight) || 30
      setRest(wholeLines(figure.offsetHeight, line))
    }
    const watch = new ResizeObserver(read)
    watch.observe(figure)
    return () => watch.disconnect()
  }, [])

  const pull = (side) => (event) => {
    if (event.button) return
    event.preventDefault()
    event.stopPropagation()
    const handle = event.currentTarget
    const sheet = box.current.closest('.ProseMirror').getBoundingClientRect().width
    const start = { x: event.clientX, w: box.current.getBoundingClientRect().width }
    const k = (side === 'right' ? 1 : -1) * (align === 'center' ? 2 : 1)
    let next = (start.w / sheet) * 100
    handle.setPointerCapture(event.pointerId)
    const move = (e) => {
      next = clamp(((start.w + (e.clientX - start.x) * k) / sheet) * 100, 10, 100)
      setLive(Math.round(next))
    }
    const end = () => {
      for (const name of ['pointerup', 'pointercancel']) handle.removeEventListener(name, end)
      handle.removeEventListener('pointermove', move)
      setLive(null)
      updateAttributes({ width: Math.round(next) })
    }
    handle.addEventListener('pointermove', move)
    for (const name of ['pointerup', 'pointercancel']) handle.addEventListener(name, end)
  }
  const keys = (event) => {
    const step = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[event.key]
    if (!step) return
    event.preventDefault()
    event.stopPropagation()
    updateAttributes({ width: clamp((width ?? 100) + step, 10, 100) })
  }

  return (
    <NodeViewWrapper className="picture" data-align={align} data-float={(align !== 'center' && (shown ?? 100) <= 70) || undefined} data-active={active || undefined} style={{ width: shown ? `${shown}%` : undefined, paddingBottom: rest }} data-drag-handle="">
      <figure ref={box}>
        {/* eslint-disable-next-line @next/next/no-img-element -- it is kept inside the document */}
        <img src={src} alt={alt || ''} draggable={false} />
        {active && (
          <>
            <span className="picture-side" data-side="left" onPointerDown={pull('left')} role="slider" tabIndex={0} onKeyDown={keys} aria-label={t('Ширина картинки', 'Picture width')} aria-valuenow={shown || 100} aria-valuemin={10} aria-valuemax={100} />
            <span className="picture-side" data-side="right" onPointerDown={pull('right')} aria-hidden="true" />
            {live != null && <output className="picture-size">{live}%</output>}
            <span className="picture-tools" contentEditable={false} onMouseDown={(e) => e.preventDefault()}>
              {[
                ['left', 'alignLeft', t('Слева, текст обтекает', 'Left, text flows around')],
                ['center', 'alignCenter', t('По центру', 'Centre')],
                ['right', 'alignRight', t('Справа, текст обтекает', 'Right, text flows around')],
              ].map(([side, icon, label]) => (
                <button key={side} type="button" title={label} aria-label={label} aria-pressed={align === side} onClick={() => updateAttributes({ align: side, ...(side !== 'center' && (!width || width > 70) ? { width: 45 } : null) })}>
                  <Icon name={icon} />
                </button>
              ))}
              {[25, 50, 75, 100].map((n) => (
                <button key={n} type="button" aria-pressed={width === n} onClick={() => updateAttributes({ width: n })}>
                  {n}%
                </button>
              ))}
              <button type="button" title={t('Удалить картинку', 'Remove picture')} aria-label={t('Удалить картинку', 'Remove picture')} onClick={() => deleteNode()}>
                <Icon name="trash" />
              </button>
            </span>
          </>
        )}
      </figure>
    </NodeViewWrapper>
  )
}

export const Picture = Image.extend({
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: null },
      width: { default: null, parseHTML: percent, renderHTML: (a) => (a.width ? { 'data-width': a.width, style: `width:${a.width}%` } : {}) },
      align: {
        default: 'center',
        parseHTML: (element) => (['left', 'center', 'right'].includes(element.getAttribute('data-align')) ? element.getAttribute('data-align') : 'center'),
        renderHTML: (a) => ({ 'data-align': a.align, ...(a.align !== 'center' && (a.width ?? 100) <= 70 && { 'data-float': '' }) }),
      },
    }
  },
  addNodeView() {
    return ReactNodeViewRenderer(View)
  },
}).configure({ allowBase64: true, inline: false })
