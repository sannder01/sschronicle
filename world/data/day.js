'use client'
import { useMemo } from 'react'
import { weekday } from '@/lib/dates'
import { useNow, useWorld } from '../ui/World'
import { useData, useStore } from './store'
import { toMinutes } from './words'

const NONE = []

/**
 * One day of the week plan together with the plans of this very date.
 * { list: [{ key, id, plan, title, start, end, room, note, kind, color, done, markable, over }], now, next, sparks, ready, error, retry, mark(entry, done) }
 * now and next are told only for today; sparks: open tasks with an hour on this day.
 */
export function useDay(day, tasks = NONE) {
  const { today, say, t } = useWorld()
  const { minutes } = useNow()
  const store = useStore()
  const week = useData('/api/timetable', { stale: 60000 })
  const from = day < today ? day : today
  const PLANS = `/api/day-plans?from=${from}`
  const plans = useData(PLANS)
  const DONE = `/api/timetable/done?day=${day}`
  const marks = useData(DONE)
  return useMemo(() => {
    const done = new Set(marks.data?.entry_ids)
    const w = weekday(day) + 1
    const shape = (e, plan) => ({
      key: `${plan ? 'p' : 'w'}${e.id}`,
      id: e.id,
      plan,
      title: e.title,
      start: e.start_min,
      end: e.end_min,
      room: e.room,
      note: e.note,
      kind: e.kind,
      color: e.color,
      markable: plan || e.checkable,
      done: plan ? e.done : done.has(e.id),
      over: day < today || (day === today && e.end_min <= minutes),
      entry: e,
    })
    const list = [
      ...(week.data ?? NONE).filter((e) => e.weekday === w).map((e) => shape(e, false)),
      ...(plans.data?.items ?? NONE).filter((e) => e.day === day).map((e) => shape(e, true)),
    ].sort((a, b) => a.start - b.start || a.end - b.end || a.id - b.id)
    const live = day === today
    return {
      list,
      minutes,
      now: live ? (list.filter((e) => e.start <= minutes && minutes < e.end).at(-1) ?? null) : null,
      next: live ? (list.find((e) => e.start > minutes) ?? null) : null,
      sparks: tasks.filter((x) => !x.completed && x.due_date === day && x.due_time).map((x) => ({ at: toMinutes(x.due_time), task: x })),
      ready: (week.data !== undefined || !!week.error) && (plans.data !== undefined || !!plans.error),
      error: week.error ?? plans.error,
      retry: () => (week.load(), plans.load()),
      async mark(e, value) {
        try {
          if (e.plan) {
            await store.change(PLANS, {
              guess: (d) => ({ ...d, items: d.items.map((x) => (x.id === e.id ? { ...x, done: value } : x)) }),
              send: () => store.api(`/api/day-plans/${e.id}`, { method: 'PATCH', body: { done: value } }),
            })
          } else {
            await store.change(DONE, {
              guess: (d) => ({ ...d, entry_ids: value ? [...d.entry_ids, e.id] : d.entry_ids.filter((x) => x !== e.id) }),
              send: () => store.api(`/api/timetable/${e.id}/done`, { method: 'PUT', body: { day, done: value } }),
            })
          }
          store.refresh('/api/hub')
        } catch {
          say({ text: t('Не удалось отметить дело', 'Could not mark it'), tone: 'bad' })
        }
      },
    }
  }, [week, plans, marks, day, today, minutes, tasks, store, PLANS, DONE, say, t])
}
