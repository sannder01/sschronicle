'use client'
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/client'

// One shared copy of /api/hub for the dock badges and the home screen.
let cache = null
let pending = null
const listeners = new Set()

async function load() {
  if (!pending) {
    pending = api('/api/hub')
      .then((data) => {
        cache = { data, at: Date.now() }
        listeners.forEach((listener) => listener(cache))
        return data
      })
      .catch(() => null)
      .finally(() => {
        pending = null
      })
  }
  return pending
}

/** Live counts for every site. Refreshes on focus when older than 30 seconds. */
export function useHub() {
  const [state, setState] = useState(cache)
  useEffect(() => {
    listeners.add(setState)
    if (!cache || Date.now() - cache.at > 30000) load()
    const onFocus = () => {
      if (!cache || Date.now() - cache.at > 30000) load()
    }
    window.addEventListener('focus', onFocus)
    return () => {
      listeners.delete(setState)
      window.removeEventListener('focus', onFocus)
    }
  }, [])
  const refresh = useCallback(() => load(), [])
  return { hub: state?.data ?? null, loaded: Boolean(state), refresh }
}

/** Small numbers for the dock: only what needs attention today. */
export function hubBadges(hub) {
  if (!hub) return {}
  const badges = {}
  const tasks = (hub.tasks?.due_today ?? 0) + (hub.tasks?.overdue ?? 0)
  if (tasks > 0) badges.tasks = tasks > 99 ? '99+' : String(tasks)
  const habits = (hub.habits?.scheduled_today ?? 0) - (hub.habits?.done_today ?? 0)
  if (habits > 0) badges.habits = String(habits)
  return badges
}
