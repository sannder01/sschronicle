'use client'
import { useMemo } from 'react'
import { habitStats } from '@/lib/habits'
import { useWorld } from '../ui/World'
import { useData, useStore } from './store'

const NONE = []
const URL = '/api/habits'

/** { list, today, ready, error, retry, mark(habit, day, done, at), save(habit), remove(habit), order(ids) } */
export function useHabits() {
  const { t, say, cheer, today } = useWorld()
  const store = useStore()
  const habits = useData(URL)
  return useMemo(() => {
    const list = habits.data ?? NONE
    const after = () => store.refresh('/api/hub', '/api/profile', '/api/quests')
    return {
      list,
      // the server's own day: its clock decides which marks are allowed
      today: list[0]?.today ?? today,
      ready: habits.data !== undefined,
      error: habits.error,
      retry: habits.load,
      async mark(habit, day, completed, at) {
        try {
          await store.change(URL, {
            guess: (all) =>
              all.map((h) => {
                if (h.id !== habit.id) return h
                const logs = [{ logged_at: day, completed }, ...h.logs.filter((l) => l.logged_at !== day)].sort((a, b) => b.logged_at.localeCompare(a.logged_at))
                return { ...h, logs, ...habitStats(h, logs) }
              }),
            send: () => store.api(`/api/habits/${habit.id}/log`, { method: 'PUT', body: { date: day, completed } }),
          })
          if (completed && day === (list[0]?.today ?? today)) {
            const rest = (store.peek(URL) ?? NONE).some((h) => h.id !== habit.id && h.scheduled_today && !h.done_today)
            cheer({ at, all: !rest && t('Все привычки на сегодня', 'All habits for today') })
          }
          after()
          return true
        } catch {
          say({ text: t('Не удалось отметить привычку', 'Could not mark the habit'), tone: 'bad' })
          return false
        }
      },
      async save({ id, name, description = '', frequency, days, color }) {
        const answer = await store.api(id ? `${URL}/${id}` : URL, { method: id ? 'PATCH' : 'POST', body: { name, description, frequency, days, color } })
        await store.load(URL)
        after()
        return answer
      },
      async remove(habit) {
        const pending = [...store.item(URL).writes]
        if (pending.length) await Promise.allSettled(pending)
        await store.change(URL, { guess: (all) => all.filter((h) => h.id !== habit.id), send: () => store.api(`${URL}/${habit.id}`, { method: 'DELETE' }) })
        after()
      },
      order: (ids) =>
        store.change(URL, { guess: (all) => ids.map((id) => all.find((h) => h.id === id)), send: () => store.api(`${URL}/order`, { method: 'PATCH', body: { ids } }) }).catch(() => {
          say({ text: t('Не удалось сохранить порядок', 'Could not save the order'), tone: 'bad' })
          store.load(URL)
        }),
    }
  }, [store, habits, t, say, cheer, today])
}
