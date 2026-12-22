'use client'
import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { api } from '@/lib/client'
import { useApp } from '@/components/AppContext'
const Context = createContext(null)
export function TasksProvider({ children }) {
  const [tasks, setTasks] = useState([]),
    [folders, setFolders] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(null)
  const { refreshProfile, setProfile } = useApp(),
    generation = useRef(0)
  const reload = useCallback(async () => {
    const current = ++generation.current
    try {
      const [a, b] = await Promise.all([api('/api/tasks'), api('/api/folders?entity_type=task')])
      if (current === generation.current) {
        setTasks(a)
        setFolders(b)
        setError(null)
      }
    } catch (err) {
      if (current === generation.current) setError(err)
    } finally {
      if (current === generation.current) setLoading(false)
    }
  }, [])
  useEffect(() => {
    reload()
    const focus = () => reload()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') reload()
    }, 30000)
    window.addEventListener('focus', focus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', focus)
    }
  }, [reload])
  async function saveTask(task, revealAfter) {
    const { id, ...body } = task
    const request = api(id ? `/api/tasks/${id}` : '/api/tasks', {
      method: id ? 'PATCH' : 'POST',
      body,
    })
    const result = revealAfter ? (await Promise.all([request, revealAfter]))[0] : await request
    generation.current++
    setTasks((items) =>
      id ? items.map((item) => (item.id === id ? result : item)) : [result, ...items],
    )
    setLoading(false)
    setError(null)
    refreshProfile()
    // finishing or reopening a repeating task adds or removes its next copy
    if (result.repeat && body.completed !== undefined) reload()
    return result
  }
  async function deleteTask(id) {
    await api(`/api/tasks/${id}`, { method: 'DELETE' })
    generation.current++
    setTasks((items) => items.filter((item) => item.id !== id))
    refreshProfile()
  }
  /** Switches Chronicle's own daily quests on or off; the server adds or removes today's. */
  async function setDailyQuests(on) {
    setProfile(
      await api('/api/profile', { method: 'PATCH', body: { settings: { daily_quests: on } } }),
    )
    await reload()
  }
  async function saveFolder(folder) {
    const { id, ...body } = folder
    await api(id ? `/api/folders/${id}` : '/api/folders', {
      method: id ? 'PATCH' : 'POST',
      body: { ...body, entity_type: 'task' },
    })
    await reload()
  }
  async function deleteFolder(id) {
    await api(`/api/folders/${id}`, { method: 'DELETE' })
    await reload()
  }
  return (
    <Context.Provider
      value={{
        tasks,
        folders,
        loading,
        error,
        reload,
        saveTask,
        deleteTask,
        setDailyQuests,
        saveFolder,
        deleteFolder,
      }}
    >
      {children}
    </Context.Provider>
  )
}
export const useTasks = () => useContext(Context)
