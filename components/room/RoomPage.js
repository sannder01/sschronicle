'use client'
// "Room": the user's own room in 3D. Look around it, walk in it as in a game, see yourself in the
// mirror. The room comes from the server in parts and only to its owner.
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchPack } from './transfer'
import './room.css'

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
  other: [
    ['Мышка: смотреть, колесо: ближе, WASD: пойти', 'Drag to look, scroll to zoom, WASD to walk'],
    ['Ведите пальцем: смотреть, двумя: ближе', 'Drag to look, pinch to zoom'],
  ],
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
  const release = () => {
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
    >
      <i ref={knob} />
    </div>
  )
}

export default function RoomPage({ room, language, motion }) {
  const t = useCallback((ru, en) => (language === 'en' ? en : ru), [language])
  const canvas = useRef(null),
    engine = useRef(null),
    [progress, setProgress] = useState(0),
    [state, setState] = useState('loading'),
    [views, setViews] = useState([]),
    [view, setView] = useState('overview'),
    [night, setNight] = useState(false),
    [touch, setTouch] = useState(false),
    [attempt, setAttempt] = useState(0)

  useEffect(() => setTouch(matchMedia('(pointer: coarse)').matches), [])
  useEffect(() => {
    const stop = new AbortController()
    let made
    setState('loading')
    ;(async () => {
      const [pack, { createRoom }] = await Promise.all([
        fetchPack(room, { signal: stop.signal, onProgress: (part) => setProgress(part * 0.8) }),
        import('./engine/room'),
      ])
      if (stop.signal.aborted) return
      made = await createRoom({
        canvas: canvas.current,
        pack,
        motion,
        onView: setView,
        onProgress: (part) => setProgress(0.8 + part * 0.2),
      })
      if (stop.signal.aborted) return made.dispose()
      engine.current = made
      setViews(pack.meta.views)
      setView('overview')
      setState('ready')
    })().catch((error) => {
      if (stop.signal.aborted) return
      console.error('[Room]', error)
      setState('failed')
    })
    return () => {
      stop.abort()
      engine.current?.dispose()
      engine.current = null
    }
  }, [room, motion, attempt])

  const open = (key) => {
    setView(key)
    engine.current?.setView(key)
  }
  const light = (value) => {
    setNight(value)
    engine.current?.setNight(value)
  }
  const playing = view === 'play'
  const buttons = [
    { key: 'overview', name: ['Обзор', 'Overview'] },
    { key: 'play', name: ['Играть', 'Play'] },
    ...(playing ? [] : views),
  ]
  return (
    <main className="room" data-state={state} data-playing={playing || undefined}>
      {/* a WebGL context cannot be taken twice, so every attempt gets a canvas of its own */}
      <canvas key={attempt} ref={canvas} aria-label={t('Комната в 3D', 'Room in 3D')} />
      <h1 className="room-title">{t('Комната', 'Room')}</h1>
      <Link className="room-home" href="/app">
        {t('В Chronicle', 'Back to Chronicle')}
      </Link>
      {state === 'ready' && (
        <>
          <p className="room-hint" key={view}>
            {t(...(HINTS[view] ?? HINTS.other)[touch ? 1 : 0])}
          </p>
          {playing && touch && (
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
          <div className="room-bar">
            <div role="group" aria-label={t('Виды', 'Views')}>
              {buttons.map(({ key, name }) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={view === key}
                  onClick={(event) => {
                    open(key)
                    // walking keys must not press the button again
                    event.currentTarget.blur()
                  }}
                >
                  {t(...name)}
                </button>
              ))}
            </div>
            <div role="group" aria-label={t('Свет', 'Light')}>
              <button type="button" aria-pressed={!night} onClick={() => light(false)}>
                {t('День', 'Day')}
              </button>
              <button type="button" aria-pressed={night} onClick={() => light(true)}>
                {t('Вечер', 'Evening')}
              </button>
            </div>
          </div>
        </>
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
