'use client'
// Something that takes the whole screen for a while: every space, the focus timer. The page
// under it is hidden, not covered, so the cubes stay visible right behind the words.
import { useEffect, useRef } from 'react'
import { StageBox } from './store'

export default function MatterOver({ name, label, onClose, children, focusFirst = true }) {
  const box = useRef(null),
    close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const root = document.documentElement,
      before = document.activeElement
    root.dataset.matterOver = name
    if (focusFirst) box.current.querySelector('[data-autofocus]')?.focus({ preventScroll: true })
    const onKey = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault()
        close.current()
      }
      if (event.key !== 'Tab') return
      // Tab walks around inside
      const stops = [...box.current.querySelectorAll('a[href], button:not(:disabled), input')],
        first = stops[0],
        last = stops[stops.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      delete root.dataset.matterOver
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [name, focusFirst])
  return (
    <div
      ref={box}
      className={`matter-over matter-over--${name}`}
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <StageBox className="matter-over-stage" />
      {children}
    </div>
  )
}
