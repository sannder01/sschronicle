'use client'
// One focus timer for the whole world and for every tab of it. The candle in the corner and the cell show it.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../data/store'
import { sound } from './sound'
import { useWorld } from './World'

export const LENGTHS = [15, 25, 50]
export const [REST, STEP, MIN, MAX] = [5, 5, 5, 95]
const LENGTH = 'chronicle-focus-minutes'
const TimerContext = createContext(null)

const read = (key) => {
  try {
    const run = JSON.parse(localStorage.getItem(key))
    return run && (run.kind === 'focus' || run.kind === 'break') && run.minutes > 0 && run.started_at && run.ends_at ? run : null
  } catch {
    return null
  }
}
export const leftOf = (run, now = Date.now()) => (run.paused_left != null ? run.paused_left : run.ends_at - now)
export const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** { run, left, share 0..1, minutes, setMinutes, start(minutes, task), pause, resume, toggle, more, reset } */
export const useTimer = () => useContext(TimerContext)

export function Timer({ children }) {
  const { user, demo, say, t, api } = useWorld()
  const store = useStore()
  const key = `chronicle-focus:${demo ? 'demo' : user?.id}`
  const [run, setRun] = useState(null)
  const [minutes, setLength] = useState(25)
  const [now, setNow] = useState(() => Date.now())
  const finishing = useRef(0)
  const again = useRef(null)

  useEffect(() => {
    setRun(read(key))
    const saved = Number(localStorage.getItem(LENGTH))
    if (saved >= MIN && saved <= MAX) setLength(saved)
    const other = (e) => e.key === key && setRun(read(key))
    window.addEventListener('storage', other)
    return () => window.removeEventListener('storage', other)
  }, [key])

  const put = useCallback(
    (next) => {
      if (next) localStorage.setItem(key, JSON.stringify(next))
      else localStorage.removeItem(key)
      setNow(Date.now())
      setRun(next)
    },
    [key],
  )
  const start = useCallback(
    (length = minutes, task = null, kind = 'focus') => {
      if (kind === 'focus' && typeof Notification !== 'undefined' && Notification.permission === 'default' && !demo) Notification.requestPermission().catch(() => {})
      finishing.current = 0
      const at = Date.now()
      put({ kind, task: task ? { id: task.id, title: task.title } : null, minutes: length, started_at: at, ends_at: at + length * 60000, paused_left: null })
    },
    [minutes, put, demo],
  )
  again.current = start

  const finish = useCallback(
    async (done) => {
      if (Date.now() - finishing.current < 5000) return
      finishing.current = Date.now()
      // another tab may have finished it already
      const real = read(key)
      if (!real || real.started_at !== done.started_at) return setRun(real)
      let quest = null
      if (done.kind === 'focus') {
        try {
          const answer = await api('/api/focus', { method: 'POST', body: { minutes: done.minutes, started_at: new Date(done.started_at).toISOString(), task_id: done.task?.id ?? null } })
          store.set('/api/focus', (old) => (old ? { ...old, ...answer } : old))
          store.refresh('/api/focus', '/api/tasks', '/api/quests', '/api/hub')
          quest = answer.quest
        } catch (error) {
          // no network or no session: the run stays and is saved later; anything else will never be accepted
          if (!(error.status >= 400 && error.status < 500 && error.status !== 401)) return
          put(null)
          return
        }
      }
      put(null)
      sound.alarm()
      const text = done.kind === 'focus' ? t(`Готово: ${done.minutes} мин`, `Done: ${done.minutes} min`) : t('Перерыв закончился', 'The break is over')
      say({
        text: quest ? `${text}. ${t('Задание дня выполнено', 'Daily quest complete')}` : text,
        ms: 12000,
        action: done.kind === 'focus' ? { label: t(`Перерыв ${REST} мин`, `Break ${REST} min`), onPress: () => again.current(REST, null, 'break') } : { label: t('Ещё 25 минут', '25 more minutes'), onPress: () => again.current(25) },
      })
      if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted' && !demo) {
        const note = new Notification('Chronicle', { body: text, tag: 'chronicle-focus' })
        note.onclick = () => {
          window.focus()
          note.close()
        }
      }
    },
    [api, key, put, say, store, t, demo],
  )

  useEffect(() => {
    if (!run || run.paused_left != null) return
    const tick = () => {
      setNow(Date.now())
      if (leftOf(run) <= 0) finish(run)
    }
    tick()
    const timer = setInterval(tick, 500)
    return () => clearInterval(timer)
  }, [run, finish])

  const value = useMemo(() => {
    const left = run ? leftOf(run, now) : minutes * 60000
    const pause = () => run && run.paused_left == null && put({ ...run, paused_left: Math.max(0, run.ends_at - Date.now()) })
    const resume = () => run?.paused_left != null && put({ ...run, ends_at: Date.now() + run.paused_left, paused_left: null })
    return {
      run,
      left,
      paused: run?.paused_left != null,
      share: run ? Math.min(1, Math.max(0, 1 - left / (run.minutes * 60000))) : 0,
      minutes,
      setMinutes: (n) => {
        const next = Math.min(MAX, Math.max(MIN, Math.round(n)))
        localStorage.setItem(LENGTH, next)
        setLength(next)
      },
      start,
      pause,
      resume,
      toggle: () => (!run ? start() : run.paused_left == null ? pause() : resume()),
      canMore: !!run && run.minutes + STEP <= MAX,
      more: () => run && run.minutes + STEP <= MAX && put({ ...run, minutes: run.minutes + STEP, ends_at: run.ends_at + STEP * 60000, paused_left: run.paused_left == null ? null : run.paused_left + STEP * 60000 }),
      reset: () => put(null),
    }
  }, [run, now, minutes, put, start])

  return <TimerContext.Provider value={value}>{children}</TimerContext.Provider>
}
