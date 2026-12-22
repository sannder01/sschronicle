'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useApp } from '@/components/AppContext'
import { useTasks } from '@/components/tasks/TasksContext'
import { Button, Dialog } from '@/components/ui'
import Icon from '@/components/Icon'
import { api } from '@/lib/client'
import './focus.css'

const LENGTHS = [15, 25, 50]
const BREAK = 5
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
    () => ({ run, now, today, start, pause, resume, stop, loadToday }),
    [run, now, today, start, pause, resume, stop, loadToday],
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}

/** The timer in the header: a clock when idle, the time left while it runs. */
export default function FocusButton() {
  const { t } = useApp(),
    { run, now, today, start, pause, resume, stop, loadToday } = useFocus(),
    [open, setOpen] = useState(false),
    [minutes, setMinutes] = useState(25)
  useEffect(() => {
    if (open) loadToday()
  }, [open, loadToday])
  const left = run ? leftOf(run, now) : 0,
    paused = run?.paused_left != null,
    share = run ? 1 - Math.max(0, left) / (run.minutes * 60000) : 0
  const what = run?.kind === 'break' ? t('Перерыв', 'Break') : t('Фокус', 'Focus')
  return (
    <>
      <button
        type="button"
        className={`focus-button ${run ? 'is-running' : ''} ${paused ? 'is-paused' : ''}`}
        aria-label={run ? `${what}: ${clock(left)}` : t('Таймер фокуса', 'Focus timer')}
        title={run?.task?.title || t('Таймер фокуса', 'Focus timer')}
        onClick={() => setOpen(true)}
      >
        <Icon name={paused ? 'pause' : 'clock'} size={18} />
        {run && <span>{clock(left)}</span>}
      </button>
      <Dialog open={open} title={what} onClose={() => setOpen(false)} className="focus-dialog">
        {run ? (
          <div className="focus-body">
            <p className="focus-clock" role="timer">
              {clock(left)}
            </p>
            <div className="focus-track" aria-hidden="true">
              <span style={{ transform: `scaleX(${share})` }} />
            </div>
            {run.task && <p className="focus-task">{run.task.title}</p>}
            <div className="focus-actions">
              <Button variant="primary" onClick={paused ? resume : pause}>
                <Icon name={paused ? 'play' : 'pause'} size={16} />
                {paused ? t('Продолжить', 'Resume') : t('Пауза', 'Pause')}
              </Button>
              <Button
                onClick={() => {
                  stop()
                  setOpen(false)
                }}
              >
                {t('Сбросить', 'Reset')}
              </Button>
            </div>
            {run.kind === 'focus' && (
              <p className="muted focus-note">
                {t(
                  'Засчитывается, когда время дойдёт до конца',
                  'Counts once the time runs all the way out',
                )}
              </p>
            )}
          </div>
        ) : (
          <div className="focus-body">
            <div
              className="segmented"
              role="radiogroup"
              aria-label={t('Сколько минут', 'How many minutes')}
            >
              {LENGTHS.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={minutes === value}
                  className={minutes === value ? 'selected' : ''}
                  onClick={() => setMinutes(value)}
                >
                  {value} {t('мин', 'min')}
                </button>
              ))}
            </div>
            <Button
              variant="primary"
              onClick={() => {
                start({ minutes })
                setOpen(false)
              }}
            >
              <Icon name="play" size={16} />
              {t('Начать', 'Start')}
            </Button>
            <p className="muted focus-note">
              {t(
                'Таймер для конкретной задачи запускается из её меню',
                'To time one task, start from the menu on its row',
              )}
            </p>
          </div>
        )}
        {today && (
          <p className="focus-today">
            {t('Сегодня', 'Today')}: {today.minutes} {t('мин', 'min')}
            <span className="muted">
              {' '}
              · {t('подходов', 'sessions')}: {today.sessions}
            </span>
          </p>
        )}
      </Dialog>
    </>
  )
}
