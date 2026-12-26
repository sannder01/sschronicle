'use client'
// The circle rises from the floor and turns to the viewer: the whole day in one look.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { clock, paint, span } from '../../data/words'
import { boxToQuad, lerp } from '../../engine/math'
import { useRouter } from '../../ui/router'
import { useRoom } from '../../ui/scene'
import { sound } from '../../ui/sound'
import { TaskSheet } from '../../ui/TaskSheet'
import { Button, Icon, Tick, useHaze } from '../../ui/things'
import { useWorld } from '../../ui/World'
import { FLOOR } from './ring'

const at = (minutes, r) => {
  const a = ((minutes / 1440) * 360 + 180) * (Math.PI / 180)
  return [r * Math.sin(a), -r * Math.cos(a)]
}
const arc = (from, to, r) => {
  const [x0, y0] = at(from, r)
  const [x1, y1] = at(to, r)
  return `M${x0.toFixed(4)} ${y0.toFixed(4)}A${r} ${r} 0 ${to - from > 720 ? 1 : 0} 1 ${x1.toFixed(4)} ${y1.toFixed(4)}`
}

export function Dial({ day, onClose }) {
  const { t } = useWorld()
  const { room } = useRoom()
  const router = useRouter()
  const dialog = useRef(null)
  const disc = useRef(null)
  const flight = useRef(null)
  const [leaving, setLeaving] = useState(false)
  const [task, setTask] = useState(null)
  const [aim, setAim] = useState(null)
  useHaze(!leaving, { blur: 6, dim: 0.4 })

  // the box goes from the four corners on the floor to a square before the eyes
  const fly = (back) => {
    const { stage } = room
    const { view } = room
    const e = disc.current
    const box = { w: e.offsetWidth, h: e.offsetHeight, x: e.offsetLeft, y: e.offsetTop }
    const low = FLOOR.map(([x, y]) => view.project(x, y, 1.57)).map(([x, y]) => [x - box.x, y - box.y])
    const high = [[0, 0], [box.w, 0], [box.w, box.h], [0, box.h]]
    flight.current?.stop()
    return (flight.current = stage.tweens.run(
      back ? 420 : 760,
      (k) => {
        const p = back ? 1 - k : k
        e.style.transform = p > 0.999 ? '' : boxToQuad(box.w, box.h, low.map((c, i) => [lerp(c[0], high[i][0], p), lerp(c[1], high[i][1], p) - Math.sin(p * Math.PI) * box.h * 0.08]))
        e.style.setProperty('--up', p.toFixed(3))
      },
      back ? 'inOut' : 'out',
    ))
  }
  useLayoutEffect(() => {
    const back = document.activeElement
    if (!dialog.current.open) dialog.current.showModal()
    sound.play('whoosh')
    fly(false)
    return () => {
      flight.current?.stop()
      if (back?.isConnected) back.focus({ preventScroll: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const close = async () => {
    if (leaving) return
    setLeaving(true)
    await fly(true)
    onClose()
  }
  // what is happening now is in the middle of the list
  const list = useRef(null)
  useEffect(() => {
    list.current?.querySelector('[data-now], [data-next]')?.scrollIntoView({ block: 'center' })
  }, [])

  const { minutes } = day
  const items = [...day.list, ...day.sparks.map((s) => ({ key: `t${s.task.id}`, start: s.at, title: s.task.title, task: s.task }))].sort((a, b) => a.start - b.start)
  return (
    <dialog
      ref={dialog}
      className="dial"
      data-leaving={leaving || undefined}
      aria-label={t('День по часам', 'The day by the clock')}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onPointerDown={(e) => e.target === dialog.current && close()}
    >
      <div className="dial-disc" ref={disc}>
        <svg viewBox="-1.12 -1.12 2.24 2.24" aria-hidden="true">
          <circle r="1.09" className="dial-stone" />
          <circle r="1" className="dial-ring" />
          <circle r=".721" className="dial-ring" />
          {Array.from({ length: 24 }, (_, h) => {
            const big = h % 6 === 0
            const [x0, y0] = at(h * 60, big ? 0.915 : 0.955)
            const [x1, y1] = at(h * 60, 0.992)
            return <path key={h} d={`M${x0} ${y0}L${x1} ${y1}`} className="dial-tick" strokeWidth={big ? 0.012 : 0.006} />
          })}
          {Array.from({ length: 12 }, (_, i) => {
            const [x, y] = at(i * 120, 1.048)
            return (
              <text key={i} x={x} y={y + 0.02} className="dial-hour">
                {i * 2}
              </text>
            )
          })}
          {day.list.map((e) => (
            <path key={e.key} d={arc(e.start, Math.max(e.end, e.start + 12), 0.835)} className="dial-arc" stroke={paint(e.color)} data-done={e.done || e.over || undefined} data-aim={aim === e.key || undefined} />
          ))}
          {day.sparks.map((s) => {
            const [x, y] = at(s.at, 0.835)
            return <circle key={s.task.id} cx={x} cy={y} r=".026" className="dial-spark" />
          })}
          <g className="dial-now" transform={`rotate(${(minutes / 1440) * 360 + 180})`}>
            <path d="M0 -.66L.016 -.72L0 -1.02L-.016 -.72Z" />
            <circle cy="-.69" r=".018" />
          </g>
        </svg>
        <div className="dial-heart">
          <p className="dial-time">{clock(minutes)}</p>
          <ul ref={list}>
            {items.map((e) => {
              const now = !e.task && day.now?.key === e.key
              return (
                <li key={e.key} data-now={now || undefined} data-next={(!e.task && day.next?.key === e.key) || undefined} data-over={e.over || undefined} onPointerEnter={() => setAim(e.key)} onPointerLeave={() => setAim(null)}>
                  <time>{clock(e.start)}</time>
                  {e.task ? (
                    <button type="button" onClick={() => setTask(e.task)}>
                      <Icon name="scroll" />
                      {e.title}
                    </button>
                  ) : (
                    <span>
                      <i style={{ '--own': paint(e.color) }} />
                      {e.title}
                      {(e.room || now) && <small>{[now && `${t('до', 'until')} ${clock(e.end)}, ${t('ещё', 'left')} ${span(e.end - minutes, t)}`, e.room].filter(Boolean).join(' · ')}</small>}
                    </span>
                  )}
                  {e.markable && <Tick checked={e.done} onChange={(v) => day.mark(e, v)} label={`${t('Сделано', 'Done')}: ${e.title}`} />}
                </li>
              )
            })}
            {!items.length && <li className="dial-free">{t('Свободный день', 'A free day')}</li>}
          </ul>
          <Button tone="quiet" icon="clock" as="a" href={router.href('/app/schedule')}>
            {t('На площадь', 'To the square')}
          </Button>
        </div>
        <Button tone="quiet" icon="close" className="dial-close" label={t('Опустить круг', 'Lower the circle')} onClick={close} />
      </div>
      {task && <TaskSheet task={task} onClose={() => setTask(null)} />}
    </dialog>
  )
}
