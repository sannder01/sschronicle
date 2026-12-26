'use client'
import { useCallback, useEffect, useSyncExternalStore } from 'react'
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

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const snapshot = () => cache
// hydration always starts from "nothing loaded", like the server render: the shell may load the
// counts before a page's own boundary hydrates, and a different first render would not match
const serverSnapshot = () => null

/** Live counts for every site. Refreshes on focus when older than 30 seconds. */
export function useHub() {
  const state = useSyncExternalStore(subscribe, snapshot, serverSnapshot)
  useEffect(() => {
    if (!cache || Date.now() - cache.at > 30000) load()
    const onFocus = () => {
      if (!cache || Date.now() - cache.at > 30000) load()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])
  // an answer already on its way was counted before the change: ask once more after it
  const refresh = useCallback(() => (pending ? pending.then(load) : load()), [])
  return { hub: state?.data ?? null, loaded: Boolean(state), refresh }
}

/** Small numbers for the dock: only what needs attention today. */
export function hubBadges(hub) {
  if (!hub) return {}
  const badges = {}
  const tasks = hub.tasks?.today_open ?? 0
  if (tasks > 0) badges.tasks = tasks > 99 ? '99+' : String(tasks)
  const habits = (hub.habits?.scheduled_today ?? 0) - (hub.habits?.done_today ?? 0)
  if (habits > 0) badges.habits = String(habits)
  return badges
}
