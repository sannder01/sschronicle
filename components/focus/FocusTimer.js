'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useApp } from '@/components/AppContext'
import { useTasks } from '@/components/tasks/TasksContext'
import { Button } from '@/components/ui'
import Icon from '@/components/Icon'
import RollingDigits from '@/components/vendor/smoothui/RollingDigits'
import { api } from '@/lib/client'
import './focus.css'

const LENGTHS = [15, 25, 50]
const BREAK = 5
const STEP = 5
const MAX = 95 // the clock has two digits for minutes
const MINUTES_KEY = 'chronicle-focus-minutes'
const Context = createContext(null)
export const useFocus = () => useContext(Context)

// a soft two-note chime made on the spot, so there is no sound file to load
function chime() {
  try {
    const audio = new (window.AudioContext || window.webkitAudioContext)()
    ;[660, 880].forEach((pitch, i) => {
      const at = audio.currentTime + i * 0.22,
        tone = audio.createOscillator(),
        volume = audio.createGain()
      tone.frequency.value = pitch
      volume.gain.setValueAtTime(0.0001, at)
      volume.gain.exponentialRampToValueAtTime(0.2, at + 0.03)
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.6)
      tone.connect(volume).connect(audio.destination)
      tone.start(at)
      tone.stop(at + 0.65)
    })
    setTimeout(() => audio.close(), 1500)
  } catch {}
}

const leftOf = (run, now) => (run.paused_left != null ? run.paused_left : run.ends_at - now)
const clock = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/**
 * The focus timer. It lives above every page, so moving around the app does not stop it, and
 * keeps its end time in localStorage, so a reload or a second tab sees the same timer.
 */
export function FocusProvider({ children }) {
  const { user, t } = useApp(),
    { reload } = useTasks()
  const key = `chronicle-focus:${user.id}`
  const [run, setRunState] = useState(null),
    [now, setNow] = useState(0),
    [today, setToday] = useState(null),
    finishing = useRef(false)

  const setRun = useCallback(
    (value) => {
      setRunState(value)
      setNow(Date.now())
      try {
        if (value) localStorage.setItem(key, JSON.stringify(value))
        else localStorage.removeItem(key)
      } catch {}
    },
    [key],
  )
  useEffect(() => {
    const read = () => {
      try {
        const saved = JSON.parse(localStorage.getItem(key) || 'null')
        setRunState(saved?.minutes && (saved.ends_at || saved.paused_left != null) ? saved : null)
      } catch {
        setRunState(null)
      }
      setNow(Date.now())
    }
    read()
    const onStorage = (event) => event.key === key && read()
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [key])

  const start = useCallback(
    ({ task = null, minutes = 25, rest = false } = {}) => {
      const at = Date.now()
      setRun({
        kind: rest ? 'break' : 'focus',
        task,
        minutes,
        started_at: at,
        ends_at: at + minutes * 60000,
        paused_left: null,
      })
      // asked only when someone starts a timer, so the end is noticed in another window
      if (typeof Notification !== 'undefined' && Notification.permission === 'default')
        Notification.requestPermission().catch(() => {})
    },
    [setRun],
  )
  const pause = useCallback(
    () => run && setRun({ ...run, paused_left: Math.max(0, run.ends_at - Date.now()) }),
    [run, setRun],
  )
  const resume = useCallback(
    () => run && setRun({ ...run, ends_at: Date.now() + run.paused_left, paused_left: null }),
    [run, setRun],
  )
  const stop = useCallback(() => setRun(null), [setRun])
  const extend = useCallback(
    (minutes) =>
      run &&
      setRun({
        ...run,
        minutes: run.minutes + minutes,
        ends_at: run.ends_at + minutes * 60000,
        paused_left: run.paused_left == null ? null : run.paused_left + minutes * 60000,
      }),
    [run, setRun],
  )
  const loadToday = useCallback(
    () =>
      api('/api/focus')
        .then(setToday)
        .catch(() => {}),
    [],
  )

  const finish = useCallback(
    async (ended) => {
      if (finishing.current) return
      finishing.current = true
      try {
        if (ended.kind === 'focus') {
          // saved before the timer is cleared: offline, it stays and is tried again
          const result = await api('/api/focus', {
            method: 'POST',
            body: {
              minutes: ended.minutes,
              started_at: new Date(ended.started_at).toISOString(),
              task_id: ended.task?.id ?? null,
            },
          })
          setToday((value) => ({ ...value, sessions: result.sessions, minutes: result.minutes }))
          if (result.quest) {
            toast.success(t('Задание дня выполнено', 'Daily quest done'), {
              description: result.quest.title,
            })
            reload()
          }
        }
        setRun(null)
        chime()
        const title =
          ended.kind === 'focus'
            ? t(`${ended.minutes} минут фокуса готово`, `${ended.minutes} minutes of focus done`)
            : t('Перерыв закончился', 'The break is over')
        toast(title, {
          description: ended.task?.title,
          duration: 12000,
          action:
            ended.kind === 'focus'
              ? {
                  label: t('Перерыв 5 мин', '5 min break'),
                  onClick: () => start({ minutes: BREAK, rest: true }),
                }
              : { label: t('Ещё 25 минут', '25 more'), onClick: () => start({ minutes: 25 }) },
        })
        if (
          document.hidden &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        )
          try {
            new Notification(title, { body: ended.task?.title || '', tag: 'chronicle-focus' })
          } catch {} // phones allow notifications only from a service worker
      } catch (error) {
        // a request the server refuses will never pass: let the timer go
        if (error.status && error.status < 500 && error.status !== 401) setRun(null)
      } finally {
        // a failed save waits a little before the next try
        setTimeout(() => (finishing.current = false), 5000)
      }
    },
    [reload, setRun, start, t],
  )

  const running = Boolean(run) && run.paused_left == null
  useEffect(() => {
    if (!running) return
    const tick = () => {
      const at = Date.now()
      setNow(at)
      if (run.ends_at <= at) finish(run)
    }
    tick()
    const timer = setInterval(tick, 500)
    return () => clearInterval(timer)
  }, [running, run, finish])

  const value = useMemo(
    () => ({ run, now, today, start, pause, resume, stop, extend, loadToday }),
    [run, now, today, start, pause, resume, stop, extend, loadToday],
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}

/**
 * The timer in the header: the clock itself with one start / pause button, and a thin line along
 * the header's edge for how far it has got. The clock opens a small panel with everything else.
 */
export default function FocusButton() {
  const { t } = useApp(),
    { run, now, today, start, pause, resume, stop, extend, loadToday } = useFocus(),
    [open, setOpen] = useState(false),
    [minutes, setMinutesState] = useState(25),
    root = useRef(null),
    toggle = useRef(null)
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(MINUTES_KEY))
      if (Number.isInteger(saved) && saved >= STEP && saved <= MAX) setMinutesState(saved)
    } catch {}
  }, [])
  const setMinutes = (value) => {
    const next = Math.min(MAX, Math.max(STEP, value))
    setMinutesState(next)
    try {
      localStorage.setItem(MINUTES_KEY, String(next))
    } catch {}
  }
  useEffect(() => {
    if (!open) return
    loadToday()
    const onDown = (event) => !root.current?.contains(event.target) && setOpen(false)
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      toggle.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, loadToday])

  const left = run ? leftOf(run, now) : minutes * 60000,
    paused = run?.paused_left != null,
    running = Boolean(run) && !paused,
    share = run ? Math.min(1, Math.max(0, 1 - left / (run.minutes * 60000))) : 0
  const what = run?.kind === 'break' ? t('Перерыв', 'Break') : t('Фокус', 'Focus')
  const action = running
    ? t('Пауза', 'Pause')
    : paused
      ? t('Продолжить', 'Resume')
      : t('Начать', 'Start')
  const act = () => (running ? pause() : paused ? resume() : start({ minutes }))
  return (
    <>
      {run && (
        <span className="focus-line" aria-hidden="true">
          <span style={{ transform: `scaleX(${share})` }} />
        </span>
      )}
      <div
        ref={root}
        className={`focus-timer ${run ? 'is-active' : ''} ${paused ? 'is-paused' : ''}`}
      >
        <button
          ref={toggle}
          type="button"
          className="focus-toggle"
          aria-label={run ? `${what}: ${clock(left)}` : t('Таймер фокуса', 'Focus timer')}
          aria-haspopup="dialog"
          aria-expanded={open}
          title={run?.task?.title || t('Таймер фокуса', 'Focus timer')}
          onClick={() => setOpen(!open)}
        >
          <Icon name="clock" size={18} />
          <RollingDigits text={clock(left)} />
        </button>
        <button
          type="button"
          className="focus-act"
          aria-label={`${action}: ${t('таймер', 'timer')}`}
          title={action}
          onClick={act}
        >
          <Icon name={running ? 'pause' : 'play'} size={14} />
        </button>
        {open && (
          <div className="focus-panel" role="dialog" aria-label={what}>
            <p className="focus-what">{run?.task?.title || what}</p>
            <div className="focus-dial">
              {!run && (
                <button
                  type="button"
                  className="focus-step"
                  aria-label={t('Меньше на 5 минут', '5 minutes less')}
                  disabled={minutes <= STEP}
                  onClick={() => setMinutes(minutes - STEP)}
                >
                  <Icon name="minus" size={18} />
                </button>
              )}
              <p className="focus-clock" role="timer">
                <span className="sr-only">{clock(left)}</span>
                <RollingDigits text={clock(left)} />
              </p>
              {!run && (
                <button
                  type="button"
                  className="focus-step"
                  aria-label={t('Больше на 5 минут', '5 minutes more')}
                  disabled={minutes >= MAX}
                  onClick={() => setMinutes(minutes + STEP)}
                >
                  <Icon name="plus" size={18} />
                </button>
              )}
            </div>
            {!run && (
              <div
                className="focus-lengths"
                role="radiogroup"
                aria-label={t('Сколько минут', 'How many minutes')}
              >
                {LENGTHS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={minutes === value}
                    onClick={() => setMinutes(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
            )}
            <div className="focus-actions">
              <Button variant="primary" onClick={act}>
                {action}
              </Button>
              {run && (
                <>
                  <Button disabled={run.minutes + STEP > MAX} onClick={() => extend(STEP)}>
                    {t('+5 мин', '+5 min')}
                  </Button>
                  <Button variant="ghost" onClick={stop}>
                    {t('Сбросить', 'Reset')}
                  </Button>
                </>
              )}
            </div>
            {today && (
              <p className="focus-today">
                {t('Сегодня', 'Today')}: {today.minutes} {t('мин', 'min')} ·{' '}
                {t('подходов', 'sessions')}: {today.sessions}
              </p>
            )}
          </div>
        )}
      </div>
    </>
  )
}
