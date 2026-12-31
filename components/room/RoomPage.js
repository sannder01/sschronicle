'use client'
// "Room": the user's own room in 3D. Look around it, walk in it as in a game, see yourself in the
// mirror, sit down at the computer (the site opens on its monitor), with the diary, or look out of
// the window. The room comes from the server in parts and only to its owner.
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { aim } from '@/world/rooms/diary/place'
import { dropRoom, keepRoom, keptRoom, leaveRoom, openDesk, siteLook } from './desk'
import { fetchPack } from './transfer'
import './room.css'

// the living book of the closed "new world". Without it the room is still a room
const DiaryBook = dynamic(() => import('@/world/rooms/diary/Solo').catch(() => () => null), {
  ssr: false,
})

const HINTS = {
  overview: [
    ['Крутите мышкой, колесо приближает', 'Drag to turn, scroll to zoom'],
    ['Крутите пальцем, двумя приближайте', 'Drag to turn, pinch to zoom'],
  ],
  play: [
    [
      'WASD: ходить, Shift: бежать, мышка: смотреть, V: от первого лица',
      'WASD to walk, Shift to run, mouse to look, V for first person',
    ],
    ['Слева ходить, справа смотреть', 'Walk on the left, look on the right'],
  ],
  window: [
    [
      'Нажмите, и полетит снежок. Попробуйте попасть в фару',
      'Click to throw a snowball. Try to hit a headlight',
    ],
    [
      'Коснитесь, и полетит снежок. Попробуйте попасть в фару',
      'Tap to throw a snowball. Try to hit a headlight',
    ],
  ],
  other: [
    ['Мышка: смотреть, колесо: ближе, WASD: пойти', 'Drag to look, scroll to zoom, WASD to walk'],
    ['Ведите пальцем: смотреть, двумя: ближе', 'Drag to look, pinch to zoom'],
  ],
}
const LIGHTS = [
  ['day', 'День', 'Day'],
  ['gold', 'Закат', 'Sunset'],
  ['night', 'Вечер', 'Evening'],
]
// what the hero can do: the button of the bar and what the key E promises next to the thing
const ACTS = {
  pc: { name: ['Компьютер', 'Computer'], near: ['Сесть за компьютер', 'Sit at the computer'] },
  diary: { name: ['Дневник', 'Diary'], near: ['Открыть дневник', 'Open the diary'] },
  window: { name: ['Двор', 'Yard'], near: ['Выглянуть во двор', 'Look out into the yard'] },
}
const STICK = 46

function Stick({ onMove, label }) {
  const knob = useRef(null),
    held = useRef(null)
  const move = (event) => {
    const { id, x, y } = held.current,
      dx = event.clientX - x,
      dy = event.clientY - y,
      far = Math.hypot(dx, dy),
      k = far > STICK ? STICK / far : 1
    if (event.pointerId !== id) return
    knob.current.style.transform = `translate(${dx * k}px, ${dy * k}px)`
    onMove((dx * k) / STICK, (dy * k) / STICK, far > STICK * 1.7)
  }
  const release = (event) => {
    if (event.pointerId !== held.current?.id) return
    held.current = null
    knob.current.style.transform = ''
    onMove(0, 0, false)
  }
  return (
    <div
      className="room-stick"
      role="img"
      aria-label={label}
      onPointerDown={(event) => {
        if (held.current) return
        const box = event.currentTarget.getBoundingClientRect()
        event.currentTarget.setPointerCapture(event.pointerId)
        held.current = {
          id: event.pointerId,
          x: box.left + box.width / 2,
          y: box.top + box.height / 2,
        }
        move(event)
      }}
      onPointerMove={(event) => held.current && move(event)}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <i ref={knob} />
    </div>
  )
}

export default function RoomPage({ room, user, language, timezone, motion }) {
  const t = useCallback((ru, en) => (language === 'en' ? en : ru), [language]),
    router = useRouter()
  const stage = useRef(null),
    engine = useRef(null),
    [progress, setProgress] = useState(0),
    [state, setState] = useState('loading'),
    [can, setCan] = useState({ gold: false, acts: [] }),
    [views, setViews] = useState([]),
    [view, setView] = useState('overview'),
    [light, setLight] = useState('day'),
    [near, setNear] = useState(null),
    [scene, setScene] = useState(null),
    [covered, setCovered] = useState(false), // the pages of the diary lie on the 3D book
    [touch, setTouch] = useState(false),
    [attempt, setAttempt] = useState(0)

  useEffect(() => setTouch(matchMedia('(pointer: coarse)').matches), [])
  useLayoutEffect(() => {
    siteLook(false)
    return () => siteLook(true)
  }, [])
  useLayoutEffect(() => {
    const stop = new AbortController(),
      canvas = document.createElement('canvas')
    // what the room tells is remembered with it: the page may go to the site and come back
    const show = (own) => {
      const listen = (name, set) => (own.on[name] = (value) => set((own[name] = value)))
      listen('view', setView)
      listen('near', setNear)
      listen('scene', setScene)
    }
    const ready = (own) => {
      keepRoom(own)
      engine.current = own.engine
      setCan(own.engine.can)
      setViews(own.views)
      setView(own.view)
      setNear(own.near)
      setLight(own.light)
      setState('ready')
    }
    const kept = keptRoom(room.id)
    if (kept) {
      // he comes back from the computer: the room is still here, he only has to get up
      show(kept)
      ready(kept)
      stage.current.append(kept.canvas)
      if (kept.scene?.key === 'pc') kept.engine.leave()
      setScene(kept.scene)
    } else {
      dropRoom()
      stage.current.append(canvas)
      setState('loading')
      const own = { id: room.id, canvas, on: {}, view: 'overview', near: null, light: 'day' }
      show(own)
      ;(async () => {
        const [pack, { createRoom }] = await Promise.all([
          fetchPack(room, {
            signal: stop.signal,
            onProgress: (part) => setProgress(part * 0.8),
          }),
          import('./engine/room'),
        ])
        if (stop.signal.aborted) return
        const made = await createRoom({
          canvas,
          pack,
          motion,
          fine: !matchMedia('(pointer: coarse)').matches,
          paper: '/world/props/leaf-right.webp',
          signal: stop.signal,
          on: own.on,
          onProgress: (part) => setProgress(0.8 + part * 0.2),
        })
        if (stop.signal.aborted) return made.dispose()
        ready(Object.assign(own, { engine: made, views: pack.meta.views }))
      })().catch((error) => {
        if (stop.signal.aborted) return
        stop.abort() // the other parts are not needed any more
        console.error('[Room]', error)
        setState('failed')
      })
    }
    return () => {
      stop.abort()
      engine.current = null
      if (keptRoom()) leaveRoom()
      else canvas.remove()
    }
  }, [room, motion, attempt])

  // the camera comes to the 3D diary so that the pages of the site lie exactly on it
  useEffect(() => {
    if (state !== 'ready') return undefined
    const tell = () => engine.current?.placeBook(aim(innerWidth, innerHeight))
    tell()
    addEventListener('resize', tell)
    return () => removeEventListener('resize', tell)
  }, [state])

  // the diary is read when everything else is ready, so that he does not wait for it at the desk
  const [warm, setWarm] = useState(false),
    hasDiary = state === 'ready' && can.acts.includes('diary')
  useEffect(() => {
    if (!hasDiary) return undefined
    const timer = setTimeout(() => setWarm(true), 4500)
    return () => clearTimeout(timer)
  }, [hasDiary])

  // he sits before the monitor: the site opens on it (on a phone, instead of the room)
  const sitting = scene?.key === 'pc' && scene.phase === 'here'
  useEffect(() => {
    if (state === 'ready') router.prefetch('/app')
  }, [state, router])
  useEffect(() => {
    const kept = keptRoom()
    if (!sitting || !kept) return
    if (!touch)
      openDesk({
        stand: t('Встать', 'Stand up'),
        full: t('На весь экран', 'Full screen'),
        small: t('На монитор', 'On the monitor'),
        // the site has not come yet: the way to it is cancelled, and he gets up
        onStand() {
          router.replace('/room')
          if (!stage.current) return // this page has gone already, the next one takes the room
          siteLook(false)
          stage.current.append(kept.canvas)
          kept.engine.leave()
        },
      })
    router.push('/app')
  }, [sitting, touch, router, t])

  const open = (key) => {
    keptRoom()?.on.view(key)
    engine.current?.setView(key)
  }
  const shine = (time) => {
    const kept = keptRoom()
    if (kept) setLight((kept.light = time))
    engine.current?.setLight(time).catch((error) => console.error('[Room] light', error))
  }
  const act = (key) => {
    engine.current?.act(key)
  }
  const coverBook = useCallback((value) => {
      setCovered(value)
      engine.current?.showBook(!value)
    }, []),
    standUp = useCallback(() => engine.current?.leave(), [])
  // walking keys must not press the button again
  const press = (run) => (event) => {
    run()
    event.currentTarget.blur()
  }
  const playing = view === 'play',
    busy = !!scene,
    thumbs = playing && touch // a game on a phone: the stick needs the place of the other buttons
  const buttons = [
    { key: 'overview', name: ['Обзор', 'Overview'] },
    ...(thumbs ? [] : [{ key: 'play', name: ['Играть', 'Play'] }]),
    ...(playing ? [] : views),
  ]
  const hint = scene ? (scene.key === 'window' && scene.phase === 'here' ? 'window' : null) : view
  return (
    <main
      className="room"
      data-state={state}
      data-playing={(playing && !busy) || undefined}
      data-act={scene?.key}
    >
      <div
        ref={stage}
        className="room-stage"
        role="img"
        aria-label={t('Комната в 3D', 'Room in 3D')}
      />
      <h1 className="room-title">{t('Комната', 'Room')}</h1>
      {!busy && (
        <Link className="room-home" href="/app">
          {t('В Chronicle', 'Back to Chronicle')}
        </Link>
      )}
      {state === 'ready' && hint && (
        <p className="room-hint" key={hint}>
          {t(...(HINTS[hint] ?? HINTS.other)[touch ? 1 : 0])}
        </p>
      )}
      {state === 'ready' && !busy && (
        <>
          {thumbs && (
            <>
              <Stick
                label={t('Джойстик', 'Joystick')}
                onMove={(...pull) => engine.current?.stick(...pull)}
              />
              <button
                type="button"
                className="room-eye"
                onClick={() => engine.current?.changeEye()}
              >
                {t('Сменить вид', 'Change view')}
              </button>
            </>
          )}
          {playing && near && (
            <button type="button" className="room-near" key={near} onClick={press(() => act(near))}>
              {!touch && <kbd aria-hidden="true">E</kbd>}
              {t(...ACTS[near].near)}
            </button>
          )}
          <div className="room-bar">
            <div role="group" aria-label={t('Виды', 'Views')}>
              {buttons.map(({ key, name }) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={view === key}
                  onClick={press(() => open(key))}
                >
                  {t(...name)}
                </button>
              ))}
            </div>
            {can.acts.length > 0 && !thumbs && (
              <div role="group" aria-label={t('Занятия', 'Things to do')}>
                {can.acts.map((key) => (
                  <button key={key} type="button" onClick={press(() => act(key))}>
                    {t(...ACTS[key].name)}
                  </button>
                ))}
              </div>
            )}
            <div role="group" aria-label={t('Свет', 'Light')}>
              {LIGHTS.filter(([time]) => time !== 'gold' || can.gold).map(([time, ...name]) => (
                <button
                  key={time}
                  type="button"
                  aria-pressed={light === time}
                  onClick={press(() => shine(time))}
                >
                  {t(...name)}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {scene?.key === 'window' && scene.phase === 'here' && (
        <button type="button" className="room-back" onClick={() => engine.current?.leave()}>
          {!touch && <kbd aria-hidden="true">E</kbd>}
          {t('Вернуться в комнату', 'Back to the room')}
        </button>
      )}
      {scene?.key === 'diary' && scene.phase === 'here' && !covered && (
        <div className="room-late">
          <p>{t('Дневник ещё не загрузился', 'The diary has not loaded yet')}</p>
          <button type="button" onClick={standUp}>
            {t('Встать', 'Stand up')}
          </button>
        </div>
      )}
      {(warm || near === 'diary' || scene?.key === 'diary') && (
        <DiaryBook
          user={user}
          language={language}
          timezone={timezone}
          motion={motion}
          light={light}
          phase={scene?.key === 'diary' ? scene.phase : ''}
          onCover={coverBook}
          onClosed={standUp}
        />
      )}
      {state !== 'ready' && (
        <div className="room-wait" role="status">
          {state === 'failed' ? (
            <>
              <p>{t('Комната не открылась', 'The room did not open')}</p>
              <button type="button" onClick={() => setAttempt((n) => n + 1)}>
                {t('Попробовать ещё раз', 'Try again')}
              </button>
            </>
          ) : (
            <>
              <p>{t('Собираю комнату', 'Putting the room together')}</p>
              <progress value={progress} max={1} />
            </>
          )}
        </div>
      )}
    </main>
  )
}
