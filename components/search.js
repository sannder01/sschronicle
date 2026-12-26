'use client'
import { useEffect, useRef } from 'react'
// Quick search (Ctrl+K): anything can ask for it, the shell opens it.
export const OPEN_SEARCH = 'chronicle:open-search'
// the tasks page opens a task's editor when search picks it
export const OPEN_TASK = 'chronicle:open-task'

// "+" in the header asks a space to start something new: /app/habits?new=1, or this event when
// that space is already open
export const OPEN_NEW = 'chronicle:open-new'
export function useOpenNew(open) {
  const latest = useRef(open)
  latest.current = open
  useEffect(() => {
    const run = () => latest.current()
    if (new URLSearchParams(window.location.search).get('new') === '1') {
      window.history.replaceState(null, '', window.location.pathname)
      run()
    }
    window.addEventListener(OPEN_NEW, run)
    return () => window.removeEventListener(OPEN_NEW, run)
  }, [])
}

export function openSearch() {
  window.dispatchEvent(new Event(OPEN_SEARCH))
}
