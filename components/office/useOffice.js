'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/client'

const EVERY = 20000

/** Statuses, asked again every 20 seconds while the page is on the screen. */
export function useOffice() {
  const [data, setData] = useState(null),
    [error, setError] = useState(null),
    pending = useRef(null)
  const load = useCallback(() => {
    pending.current ??= api('/api/office')
      .then((next) => {
        setData(next)
        setError(null)
      })
      .catch(setError)
      .finally(() => (pending.current = null))
    return pending.current
  }, [])
  useEffect(() => {
    let timer = 0
    const watch = () => {
      clearInterval(timer)
      if (document.hidden) return
      load()
      timer = setInterval(load, EVERY)
    }
    watch()
    document.addEventListener('visibilitychange', watch)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', watch)
    }
  }, [load])
  return { data, error, load }
}
