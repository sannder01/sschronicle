'use client'
// SmoothUI - Number Flow (MIT, https://smoothui.dev), reduced to its rolling digit.
import { useLayoutEffect, useEffect, useRef } from 'react'
import './RollingDigits.css'

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect
const OPTIONS = { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }

function Digit({ value }) {
  const shown = useRef(value),
    previous = useRef(null),
    next = useRef(null)
  useBrowserLayoutEffect(() => {
    const old = shown.current
    shown.current = value
    if (old === value || document.documentElement.dataset.motion === 'off') return
    previous.current.textContent = old
    const animations = [
      previous.current.animate(
        [
          { opacity: 1, transform: 'translateY(0%)' },
          { opacity: 0, transform: 'translateY(-60%)' },
        ],
        OPTIONS,
      ),
      next.current.animate(
        [
          { opacity: 0, transform: 'translateY(60%)' },
          { opacity: 1, transform: 'translateY(0%)' },
        ],
        OPTIONS,
      ),
    ]
    return () => animations.forEach((animation) => animation.cancel())
  }, [value])
  return (
    <span className="rolling-digit">
      <span ref={previous} className="rolling-digit-old" />
      <span ref={next}>{value}</span>
    </span>
  )
}

/** Text such as "24:59" whose digits roll when they change. Decorative: label it nearby. */
export default function RollingDigits({ text }) {
  return (
    <span className="rolling-digits" aria-hidden="true">
      {[...text].map((char, index) =>
        /\d/.test(char) ? (
          <Digit key={text.length - index} value={char} />
        ) : (
          <span key={text.length - index}>{char}</span>
        ),
      )}
    </span>
  )
}
