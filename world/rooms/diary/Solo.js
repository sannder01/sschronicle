'use client'
// The same diary by itself, without the painted place around it: somebody else has a table and opens a book on it
// (the user's own 3D room, components/room), and the living pages of the site come to lie on that book.
// There is no WebGL here: one pixel of the painting is one pixel of the screen. The address bar is left alone.
import '../../ui/world.css'
import '../../ui/things.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/client'
import { validDate } from '@/lib/dates'
import { createData, DataContext } from '../../data/store'
import { Tweens } from '../../engine/tween'
import { Back, useBackStep } from '../../ui/back'
import { useToday, WorldContext } from '../../ui/context'
import { Asking, Messages } from '../../ui/Messages'
import { origin, RouterContext } from '../../ui/router'
import { RoomContext, StageContext, ViewContext } from '../../ui/scene'
import { Book } from './Book'
import './diary.css'
import './solo.css'

const FADE = 280 // a little longer than the fade in solo.css

/** What the book asks of the stage, the place and the painting when there are none. */
function makeTable() {
  const sized = new Set()
  const read = () => ({ w: window.innerWidth, h: window.innerHeight })
  const stage = {
    size: read(),
    dpr: window.devicePixelRatio || 1,
    tweens: new Tweens(),
    haze: 0,
    dim: 1,
    on(name, fn) {
      if (name !== 'size') return () => {}
      sized.add(fn)
      return () => sized.delete(fn)
    },
    touch() {},
  }
  const view = {
    id: 'desk',
    shot: 'desk',
    stage,
    nodes: new Set(),
    plate: { depth: () => 1, grid: true },
    get target() {
      return this.solve()
    },
    solve: () => ({ x: stage.size.w / 2, y: stage.size.h / 2, w: stage.size.w }),
    project: (x, y) => [x, y],
  }
  const room = {
    view,
    before: view,
    shot: 'desk',
    shots: { desk: {} },
    arrived: true,
    subscribe: () => () => {},
    plateOf: () => view.id,
    go() {},
    skip() {},
    fly: (ms, step, curve) => stage.tweens.run(ms, step, curve),
  }
  return {
    stage,
    view,
    room,
    clock: 1,
    resize() {
      stage.size = read()
      stage.dpr = window.devicePixelRatio || 1
      for (const fn of sized) fn()
      for (const node of view.nodes) {
        node.measure()
        node.place(true)
      }
    },
  }
}

/** One step back: the pen is put down, then the book is shut. Esc does the same. */
function StepBack() {
  const step = useBackStep()
  return (
    step && (
      <button type="button" className="solo-back" onClick={step.run}>
        <kbd aria-hidden="true">Esc</kbd>
        {step.label}
      </button>
    )
  )
}

/**
 * phase: 'going' while he sits down (the pages are painted beforehand, nobody sees them yet), 'here' when the book on
 * the table lies open and the pages may come. onCover(true): they lie on it and hide it completely, onCover(false):
 * they are about to fade away. onClosed: they are gone. light: the hour in that room.
 */
export default function Solo({ user, language, timezone, motion, light, phase, onCover, onClosed }) {
  const lang = language === 'en' ? 'en' : 'ru'
  const today = useToday(timezone)
  const [store] = useState(() => createData(api))
  const [table] = useState(makeTable)
  const [day, setDay] = useState(null)
  const [ready, setReady] = useState(false)
  const [shown, setShown] = useState(false)
  const messages = useRef(null)
  const asking = useRef(null)
  const timer = useRef(0)

  // the book is opened and shut on the table; here it only comes and goes
  table.stage.tweens.still = () => !shown || !motion || document.hidden

  const open = !!day || shown
  useEffect(() => {
    if (!open) return undefined
    // a frame that took long (a new sheet is being painted) must not eat the movement: time waits for it
    let last = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      frame = requestAnimationFrame(tick)
      table.clock += Math.min(34, Math.max(0, now - last))
      last = now
      table.stage.tweens.tick(table.clock)
    })
    return () => cancelAnimationFrame(frame)
  }, [table, open])
  useEffect(() => {
    window.addEventListener('resize', table.resize)
    return () => window.removeEventListener('resize', table.resize)
  }, [table])
  useEffect(() => () => clearTimeout(timer.current), [])

  const later = useCallback((run) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(run, FADE)
  }, [])
  useEffect(() => {
    if (!ready || phase !== 'here') return
    setShown(true)
    later(() => onCover?.(true))
  }, [ready, phase, later, onCover])
  const close = useCallback(() => {
    onCover?.(false)
    setShown(false)
    later(() => {
      setReady(false)
      setDay(null)
    })
  }, [later, onCover])
  const soon = phase === 'going' || phase === 'here'
  useEffect(() => {
    if (soon) setDay((now) => now ?? today)
    else if (day) close() // he has got up by himself
    // the day the book was opened stays, even if midnight comes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soon])
  const router = useMemo(() => {
    const go = (target) => {
      const asked = new URL(target, window.location.origin).searchParams.get('day')
      if (asked === null) close()
      else if (validDate(asked) && !asked.startsWith('0000')) setDay(asked)
    }
    return { base: '', path: '/app/diary', hash: '', params: new URLSearchParams(day ? { day } : {}), place: null, href: (to) => to, go, swap: go }
  }, [day, close])
  const world = useMemo(
    () => ({
      user,
      lang,
      t: (ru, en) => (lang === 'en' ? en : ru),
      today,
      timezone,
      api,
      say: (message) => messages.current?.say(message),
      ask: (question) => asking.current?.ask(question) ?? Promise.resolve(false),
    }),
    [user, lang, today, timezone],
  )

  return (
    <DataContext.Provider value={store}>
      <RouterContext.Provider value={router}>
        <WorldContext.Provider value={world}>
          <StageContext.Provider value={table.stage}>
            <RoomContext.Provider value={table.room}>
              <ViewContext.Provider value={table.view}>
                <Back>
                  <section
                    className="world solo"
                    data-state="lit"
                    data-light={light}
                    data-ready={ready || undefined}
                    data-shown={shown || undefined}
                    inert={!shown}
                    aria-label={world.t('Дневник', 'Diary')}
                    onPointerDownCapture={(event) => {
                      origin.x = event.clientX / window.innerWidth
                      origin.y = event.clientY / window.innerHeight
                      origin.at = performance.now()
                    }}
                  >
                    <div className="view" data-on="true">
                      <Book
                        day={day}
                        awake={shown}
                        onOpened={() => setReady(true)}
                        onClosed={onClosed}
                      />
                    </div>
                    <StepBack />
                  </section>
                </Back>
                <Messages ref={messages} />
                <Asking ref={asking} t={world.t} />
              </ViewContext.Provider>
            </RoomContext.Provider>
          </StageContext.Provider>
        </WorldContext.Provider>
      </RouterContext.Provider>
    </DataContext.Provider>
  )
}
