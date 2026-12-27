'use client'
import { Component, createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { api as realApi } from '@/lib/client'
import { todayInZone } from '@/lib/dates'
import { PLACES, placeByKey } from '../data/places'
import { createData, DataContext, useData, useStore } from '../data/store'
import { Stage } from '../engine/stage'
import { Back } from './back'
import { Cheer } from './Cheer'
import { Timer } from './focus'
import { Hud } from './Hud'
import { Asking, Messages } from './Messages'
import { origin, Router, useRouter } from './router'
import { cx, FrameContext, StageContext, useStage } from './scene'
import './world.css'
import './things.css'
import './hud.css'

const rooms = {
  home: lazy(() => import('../rooms/home/Home')),
  tasks: lazy(() => import('../rooms/tasks/Tasks')),
  habits: lazy(() => import('../rooms/habits/Habits')),
  challenges: lazy(() => import('../rooms/challenges/Challenges')),
  schedule: lazy(() => import('../rooms/schedule/Schedule')),
  calendar: lazy(() => import('../rooms/calendar/Calendar')),
  board: lazy(() => import('../rooms/board/Board')),
  learning: lazy(() => import('../rooms/learning/Learning')),
  notes: lazy(() => import('../rooms/notes/Notes')),
  diary: lazy(() => import('../rooms/diary/Diary')),
  lab: lazy(() => import('../rooms/lab/Lab')),
  brain: lazy(() => import('../rooms/brain/Brain')),
  office: lazy(() => import('../rooms/office/Office')),
  progress: lazy(() => import('../rooms/progress/Progress')),
  profile: lazy(() => import('../rooms/profile/Profile')),
  focus: lazy(() => import('../rooms/focus/Focus')),
  portals: lazy(() => import('../rooms/portals/Portals')),
}

const WorldContext = createContext(null)
/** { user, profile, settings, save, lang, t, today, timezone, api, demo, say, ask, cheer } */
export const useWorld = () => useContext(WorldContext)

const DEFAULTS = { theme: 'system', language: 'ru', timezone: 'UTC', animations: true, daily_quests: true, accent: 'graphite' }

function useToday(timezone) {
  const [today, setToday] = useState(() => todayInZone(timezone))
  useEffect(() => {
    const read = () => setToday(todayInZone(timezone))
    read()
    const timer = setInterval(read, 20000)
    return () => clearInterval(timer)
  }, [timezone])
  return today
}

/** Hours and minutes of the user's own day, renewed every 20 seconds: { minutes, weekday 1..7 }. */
export function useNow() {
  const { timezone } = useWorld()
  const read = useCallback(() => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', { timeZone: timezone, hourCycle: 'h23', hour: 'numeric', minute: 'numeric', weekday: 'short' })
        .formatToParts(new Date())
        .map((p) => [p.type, p.value]),
    )
    return { minutes: +parts.hour * 60 + +parts.minute, weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday) + 1 }
  }, [timezone])
  const [now, setNow] = useState(read)
  useEffect(() => {
    const tick = () => setNow((old) => ((next) => (next.minutes === old.minutes && next.weekday === old.weekday ? old : next))(read()))
    tick()
    const timer = setInterval(tick, 20000)
    return () => clearInterval(timer)
  }, [read])
  return now
}

function Provider({ demo, user, children }) {
  const store = useStore()
  const { data: profile } = useData('/api/profile')
  const settings = useMemo(() => ({ ...DEFAULTS, ...profile?.settings }), [profile])
  const lang = settings.language === 'en' ? 'en' : 'ru'
  const today = useToday(settings.timezone)
  const messages = useRef(null)
  const asking = useRef(null)
  const joy = useRef(null)
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    const root = document.documentElement
    root.lang = lang
    root.dataset.motion = settings.animations ? 'on' : 'off'
  }, [lang, settings.animations])

  const value = useMemo(() => {
    const t = (ru, en) => (lang === 'en' ? en : ru)
    return {
      demo,
      user: profile?.user ?? user,
      profile,
      settings,
      lang,
      t,
      today,
      timezone: settings.timezone,
      api: store.api,
      /** say('Сохранено'), say({ text, tone: 'bad', action: { label, onPress } }) */
      say: (message) => messages.current?.say(message),
      /** await ask({ title, text, yes, no, danger }) → true or false */
      ask: (question) => asking.current?.ask(question) ?? Promise.resolve(false),
      /** cheer({ at: event or element, xp: 25, all: 'Все дела на сегодня' }): light flies from there */
      cheer: (joyful) => joy.current?.cheer(joyful),
      /** save({ language: 'en' }) changes the settings at once and tells the server; name and avatar go in the second argument. */
      save: (change, own) => {
        const back = store.set('/api/profile', (p) => p && { ...p, user: { ...p.user, ...own }, settings: { ...p.settings, ...change } })
        const run = async () => {
          try {
            const next = await store.api('/api/profile', { method: 'PATCH', body: { ...own, ...(change && { settings: change }) } })
            store.set('/api/profile', next)
            return next
          } catch (error) {
            back()
            messages.current?.say({ text: t('Не удалось сохранить. Попробуйте ещё раз.', 'Could not save. Please try again.'), tone: 'bad' })
            throw error
          }
        }
        return (queue.current = queue.current.catch(() => {}).then(run))
      },
    }
  }, [demo, user, profile, settings, lang, today, store])

  return (
    <WorldContext.Provider value={value}>
      <Timer>
        <Back>{children}</Back>
      </Timer>
      <Messages ref={messages} />
      <Asking ref={asking} t={value.t} />
      <Cheer ref={joy} t={value.t} />
    </WorldContext.Provider>
  )
}

/** Catches a broken place: the rest of the world stays, and the place can be opened again. */
class Safe extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) {
    return { error }
  }
  componentDidCatch(error) {
    console.error(error)
    this.props.onError?.(error)
  }
  render() {
    return this.state.error ? null : this.props.children
  }
}

let count = 0

/** Places come and go here. The next one is loaded behind the scene, then a ring of light opens into it. */
function Host() {
  const stage = useStage()
  const router = useRouter()
  const { t } = useWorld()
  const key = router.place && rooms[router.place.key] ? router.place.key : 'home'
  const [frames, setFrames] = useState(() => [{ id: ++count, key, at: [0.5, 0.5] }])
  const [waiting, setWaiting] = useState(null)
  const [broken, setBroken] = useState(null)
  const [arrived, setArrived] = useState(null)
  const list = useRef(frames)
  list.current = frames

  useEffect(() => {
    if (list.current[list.current.length - 1].key === key) return
    const fresh = performance.now() - origin.at < 1200
    const next = { id: ++count, key, at: fresh ? [origin.x, origin.y] : [0.5, 0.45] }
    setBroken(null)
    setFrames((old) => [...old.filter((f) => f.shown), next])
    const timer = setTimeout(() => setWaiting(next), 220)
    return () => clearTimeout(timer)
  }, [key])

  const enter = async (frame, room) => {
    if (frame.room === room) return
    frame.room = room
    try {
      await room.open()
    } catch (error) {
      console.error(error)
      setBroken(frame)
      return
    }
    if (room.gone || list.current[list.current.length - 1] !== frame) return
    setWaiting(null)
    frame.shown = true
    const old = stage.room
    const { element } = frame
    stage.rooms.push(room)
    room.arrive()
    stage.settled = false
    if (!old) {
      stage.emit('first')
      element.dataset.state = 'here'
      const u = room.view.plate.uniforms
      if (room.light) u.uFrom.value.set(...room.light)
      element.style.setProperty('--ms', '1100ms')
      await stage.tweens.run(2100, (p) => (u.uReveal.value = p), 'linear')
    } else {
      const before = list.current.find((f) => f.room === old)
      if (before?.element) before.element.dataset.state = 'leaving'
      element.dataset.state = 'here'
      element.style.setProperty('--ms', '260ms')
      const view = room.view
      const goal = view.target
      const [x, y] = [frame.at[0] * stage.size.w, frame.at[1] * stage.size.h]
      await stage.cross(old.view, view, {
        ms: 1000,
        style: 'ring',
        at: frame.at,
        lead: (p) => {
          const grow = p ** 1.7
          view.set({ ...goal, w: goal.w * 0.9, push: goal.push - 0.03 }, goal, 1 - (1 - p) ** 2.4)
          element.style.clipPath = p < 1 ? `circle(${grow * (Math.hypot(stage.size.w, stage.size.h) + stage.size.h * 0.16)}px at ${x}px ${y}px)` : ''
        },
      })
      stage.rooms = stage.rooms.filter((r) => r !== old)
      stage.touch?.(2)
      setFrames((all) => all.filter((f) => f.id >= frame.id))
    }
    // someone has already gone further
    if (stage.room !== room) return
    stage.settled = true
    setArrived(frame.key)
    window.dispatchEvent(new CustomEvent('chronicle:world-arrived', { detail: frame.key }))
    if (!element.contains(document.activeElement)) element.focus({ preventScroll: true })
    room.rest()
  }

  const last = frames[frames.length - 1]
  useEffect(() => {
    document.title = `${t(...placeByKey[key].name)} · Chronicle`
  }, [key, t])

  return (
    <>
      {frames.map((frame) => {
        const Place = rooms[frame.key]
        return (
          <FrameContext.Provider
            key={frame.id}
            value={
              (frame.context ??= {
                key: frame.key,
                enter: (room) => enter(frame, room),
                leave: (room) => (stage.rooms = stage.rooms.filter((r) => r !== room)),
              })
            }
          >
            <main
              id={frame === last ? 'main' : undefined}
              tabIndex={-1}
              className="frame"
              data-place={frame.key}
              data-state="waiting"
              inert={frame !== last}
              ref={(element) => {
                if (element) frame.element = element
              }}
            >
              <Safe onError={() => setBroken(frame)}>
                <Suspense fallback={null}>
                  <Place />
                </Suspense>
              </Safe>
            </main>
          </FrameContext.Provider>
        )
      })}
      {waiting && waiting === last && !broken && (
        <div className="opening" style={{ left: `${waiting.at[0] * 100}%`, top: `${waiting.at[1] * 100}%` }} aria-hidden="true" />
      )}
      {broken && (
        <div className="lost-way" role="alert">
          <p>{t('Дорога сюда пока закрыта. Проверьте связь и попробуйте ещё раз.', 'The way here is closed for now. Check your connection and try again.')}</p>
          <button type="button" onClick={() => location.reload()}>
            {t('Повторить', 'Retry')}
          </button>
        </div>
      )}
      <p className="sr" aria-live="polite">
        {arrived ? `${t(...placeByKey[arrived].place)}: ${t(...placeByKey[arrived].name)}` : ''}
      </p>
    </>
  )
}

function Scene({ children }) {
  const canvas = useRef(null)
  const root = useRef(null)
  const router = useRouter()
  const { t } = useWorld()
  const [stage, setStage] = useState(null)
  const [state, setState] = useState('dark')
  const [guide, setGuide] = useState(false)
  const [peek, setPeek] = useState(false)
  const keep = useRef(null)

  useEffect(() => {
    let timer = 0
    const onArrived = (e) => {
      const place = e.detail
      if (!place) return
      const seenKey = `chronicle-world-seen:${place}`
      try {
        if (localStorage.getItem(seenKey)) return
        localStorage.setItem(seenKey, '1')
      } catch {
        return
      }
      clearTimeout(timer)
      setGuide(true)
      timer = setTimeout(() => setGuide(false), 6000)
    }
    const onPeek = (e) => setPeek(!!e.detail)
    window.addEventListener('chronicle:world-arrived', onArrived)
    window.addEventListener('chronicle:world-guide', onPeek)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('chronicle:world-arrived', onArrived)
      window.removeEventListener('chronicle:world-guide', onPeek)
    }
  }, [])

  useEffect(() => {
    clearTimeout(keep.current?.farewell)
    let one = keep.current
    if (!one) {
      try {
        const level = localStorage.getItem('chronicle-world-level') ?? 'auto'
        one = keep.current = new Stage(canvas.current, { level })
        // for looking inside from the console while the site is being made
        if (process.env.NODE_ENV !== 'production') window.stage = one
      } catch (error) {
        console.error(error)
        setState('blind')
        return
      }
    }
    setStage(one)
    const off = [one.listen(root.current), one.on('first', () => setState('lit')), one.on('restored', () => location.reload())]
    return () => {
      off.forEach((fn) => fn())
      one.farewell = setTimeout(() => {
        one.dispose()
        keep.current = null
      }, 60)
    }
  }, [])

  // the next place opens from where the finger or the mouse was, links inside the world do not reload the page
  useEffect(() => {
    const element = root.current
    const press = (event) => {
      origin.x = event.clientX / window.innerWidth
      origin.y = event.clientY / window.innerHeight
      origin.at = performance.now()
      keep.current?.crossing?.flight?.finish()
      keep.current?.room?.skip()
    }
    const click = (event) => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = event.target.closest?.('a[href]')
      if (!link || link.target || link.hasAttribute('download') || link.origin !== location.origin) return
      const own = router.base ? link.pathname === router.base || link.pathname.startsWith(`${router.base}/`) : link.pathname === '/app' || link.pathname.startsWith('/app/')
      if (!own) return
      event.preventDefault()
      const box = link.getBoundingClientRect()
      if (!event.detail) {
        origin.x = (box.left + box.width / 2) / window.innerWidth
        origin.y = (box.top + box.height / 2) / window.innerHeight
        origin.at = performance.now()
      }
      router.go(link.pathname + link.search + link.hash)
    }
    element.addEventListener('pointerdown', press, true)
    element.addEventListener('click', click)
    return () => {
      element.removeEventListener('pointerdown', press, true)
      element.removeEventListener('click', click)
    }
  }, [router])

  return (
    <div className="world" ref={root} data-state={state} data-guide={guide || peek ? 'on' : undefined}>
      <a className="skip" href="#main">
        {t('К содержимому', 'Skip to content')}
      </a>
      <canvas ref={canvas} aria-hidden="true" />
      {state === 'blind' ? (
        <Blind t={t} />
      ) : (
        stage && (
          <StageContext.Provider value={stage}>
            <Host />
            <Hud />
            {children}
          </StageContext.Provider>
        )
      )}
      <div className="night" aria-hidden="true">
        <i className="wick" />
      </div>
    </div>
  )
}

/** No WebGL here: the painted world cannot be shown, but everything works in the old version. */
function Blind({ t }) {
  return (
    <main id="main" className="lost-way">
      <h1>{t('Здесь слишком темно', 'It is too dark here')}</h1>
      <p>
        {t(
          'Этот браузер не может показать новый мир: в нём выключена или не работает 3D-графика (WebGL). Все ваши записи на месте, с ними можно работать в старой версии.',
          'This browser cannot show the new world: 3D graphics (WebGL) are off or do not work. All your records are safe, you can use them in the old version.',
        )}
      </p>
      <a href="/api/version?to=classic">{t('Открыть старую версию', 'Open the old version')}</a>
    </main>
  )
}

/**
 * The new world. base: '' on the real site, '/world-demo' on the open page; api: a stand-in for the server;
 * user and profile come from the server page, so the first picture is already in the right language.
 */
export default function World({ base = '', first, user = null, profile = null, demo = false, api = realApi, children }) {
  const [store] = useState(() => {
    const data = createData(api)
    if (profile) {
      data.set('/api/profile', profile)
      data.item('/api/profile').at = Date.now()
    }
    return data
  })
  useEffect(() => {
    const wake = () => !document.hidden && store.wake(30000)
    window.addEventListener('focus', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      window.removeEventListener('focus', wake)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [store])
  return (
    <DataContext.Provider value={store}>
      <Router base={base} first={first}>
        <Provider demo={demo} user={user}>
          <Scene>{children}</Scene>
        </Provider>
      </Router>
    </DataContext.Provider>
  )
}

export { PLACES, cx }
