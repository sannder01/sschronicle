'use client'
import { useMemo } from 'react'
import { useWorld } from '../ui/World'
import { useData, useStore } from './store'
import { isTodayTask, xpOf } from './words'

const NONE = []
const LIST = '/api/tasks'
const FOLDERS = '/api/folders?entity_type=task'

/**
 * Tasks and their folders for any place. Changes are seen at once and taken back if the server refuses.
 * { list, folders, ready, error, retry, save, done, step, remove, saveFolder, removeFolder }
 * save, remove and folder actions throw on failure (the form keeps what was typed); done and step only tell about it.
 */
export function useTasks() {
  const { t, today, say, cheer } = useWorld()
  const store = useStore()
  const tasks = useData(LIST, { every: 30000 })
  const folders = useData(FOLDERS)
  return useMemo(() => {
    const swap = (task) => (list) => (list.some((x) => x.id === task.id) ? list.map((x) => (x.id === task.id ? task : x)) : [task, ...list])
    const after = () => store.refresh('/api/hub', '/api/profile', '/api/quests')
    const trouble = () => say({ text: t('Не удалось изменить задачу', 'Could not change the task'), tone: 'bad' })
    return {
      list: tasks.data ?? NONE,
      folders: folders.data ?? NONE,
      ready: tasks.data !== undefined,
      error: tasks.error,
      retry: () => (tasks.load(), folders.load()),
      /** With an id: sends only the given fields. Without: makes a new one. Returns the task. */
      async save({ id, ...body }) {
        const answer = await store.change(LIST, {
          guess: id && ((list) => list.map((x) => (x.id === id ? { ...x, ...body, subtasks: x.subtasks } : x))),
          send: () => store.api(id ? `/api/tasks/${id}` : LIST, { method: id ? 'PATCH' : 'POST', body }),
          settle: (list, task) => swap(task)(list),
        })
        after()
        return answer
      },
      /** Presses the seal, or takes it off. at: the event or element the light flies from. */
      async done(task, completed = true, at) {
        try {
          const left = completed && isTodayTask(task, today) && !(store.peek(LIST) ?? NONE).some((x) => x.id !== task.id && isTodayTask(x, today))
          const answer = await store.change(LIST, {
            guess: (list) => list.map((x) => (x.id === task.id ? { ...x, completed, status: completed ? 'done' : 'todo', completed_at: completed ? new Date().toISOString() : null } : x)),
            send: () => store.api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { completed } }),
            settle: (list, next) => swap(next)(list),
          })
          if (completed) cheer({ at, xp: xpOf(task), all: left && t('Все дела на сегодня', 'Everything for today') })
          if (task.repeat) store.load(LIST)
          after()
          return answer
        } catch {
          trouble()
        }
      },
      async step(task, id, done) {
        try {
          await store.change(LIST, {
            guess: (list) => list.map((x) => (x.id === task.id ? { ...x, subtasks: x.subtasks.map((s) => (s.id === id ? { ...s, done } : s)) } : x)),
            send: () => store.api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { subtask: { id, done } } }),
            settle: (list, next) => swap(next)(list),
          })
        } catch {
          trouble()
        }
      },
      async remove(task) {
        const pending = [...store.item(LIST).writes]
        if (pending.length) await Promise.allSettled(pending)
        await store.change(LIST, { guess: (list) => list.filter((x) => x.id !== task.id), send: () => store.api(`/api/tasks/${task.id}`, { method: 'DELETE' }) })
        after()
      },
      async saveFolder({ id, ...body }) {
        const answer = await store.api(id ? `/api/folders/${id}` : '/api/folders', { method: id ? 'PATCH' : 'POST', body: id ? body : { entity_type: 'task', ...body } })
        await Promise.all([folders.load(), id ? null : tasks.load()])
        return answer
      },
      async removeFolder(folder) {
        await store.api(`/api/folders/${folder.id}`, { method: 'DELETE' })
        await Promise.all([folders.load(), tasks.load()])
      },
    }
  }, [store, tasks, folders, t, today, say, cheer])
}
