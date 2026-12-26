'use client'
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Circle } from './Magic'
import { origin } from './router'
import { sound } from './sound'

let count = 0

/** The joy of a finished thing: "+25 XP" flies up from the finger; the last thing of the day opens a golden circle. */
export const Cheer = forwardRef(function Cheer({ t }, ref) {
  const [list, setList] = useState([])
  const [all, setAll] = useState(null)
  const timer = useRef(0)
  useImperativeHandle(ref, () => ({
    cheer({ at, xp, all: text } = {}) {
      const box = at?.getBoundingClientRect?.() ?? at?.currentTarget?.getBoundingClientRect?.()
      const one = { id: ++count, xp, x: box ? box.left + box.width / 2 : origin.x * innerWidth, y: box ? box.top + box.height / 2 : origin.y * innerHeight }
      sound.play('spark')
      if (xp) {
        setList((old) => [...old.slice(-4), one])
        setTimeout(() => setList((old) => old.filter((x) => x.id !== one.id)), 1500)
      }
      if (text) {
        clearTimeout(timer.current)
        timer.current = setTimeout(() => {
          sound.play('chime')
          setAll(text)
          timer.current = setTimeout(() => setAll(null), 2600)
        }, 620)
      }
    },
  }))
  useEffect(() => {
    if (!all) return
    const off = (e) => (e.type !== 'keydown' || e.key === 'Escape') && setAll(null)
    window.addEventListener('keydown', off)
    return () => window.removeEventListener('keydown', off)
  }, [all])
  return (
    <>
      {list.map((one) => (
        <b key={one.id} className="cheer-xp" style={{ left: one.x, top: one.y }} aria-hidden="true">
          +{one.xp} XP
        </b>
      ))}
      <div className="cheer-all" data-on={!!all} role="status" onPointerDown={() => setAll(null)}>
        {all && (
          <>
            <Circle seed={all} star={8} turn={40} />
            <p>
              <b>{t('Готово', 'Done')}</b>
              <span>{all}</span>
            </p>
          </>
        )}
      </div>
    </>
  )
})
