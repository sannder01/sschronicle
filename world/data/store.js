'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from 'react'

/**
 * Answers of the API, one copy for the whole world. Places read them with useData(), change them at
 * once with set() and ask again with load(). A change made while an answer is on its way wins.
 */
export function createData(api) {
  const items = new Map()

  const item = (url) => {
    let one = items.get(url)
    if (!one) {
      one = { url, state: { data: undefined, error: null, loading: false }, at: 0, version: 0, users: new Set(), writes: new Set(), promise: null, again: false }
      items.set(url, one)
    }
    return one
  }
  const put = (one, change) => {
    one.state = { ...one.state, ...change }
    for (const fn of one.users) fn()
  }

  function load(url) {
    const one = item(url)
    if (one.promise) {
      // the running request may have started before the change that asks for a fresh answer
      one.again = true
      return one.promise
    }
    const run = async () => {
      do {
        one.again = false
        const version = one.version
        if (!one.state.loading) put(one, { loading: true })
        try {
          const data = await api(url)
          // a change is on its way: this answer may not know about it yet
          if (one.writes.size) await Promise.allSettled([...one.writes])
          if (version === one.version) {
            one.at = Date.now()
            put(one, { data, error: null })
          } else one.again = true
        } catch (error) {
          put(one, { error })
          one.at = Date.now()
          break
        }
      } while (one.again)
      one.promise = null
      put(one, { loading: false })
      return one.state.data
    }
    one.promise = run()
    return one.promise
  }

  /** Changes the copy on the screen at once. Returns a function that puts the old one back. */
  function set(url, change) {
    const one = item(url)
    const before = one.state.data
    const mine = ++one.version
    put(one, { data: typeof change === 'function' ? change(before) : change })
    return () => {
      if (one.version !== mine) return void load(url)
      one.version++
      put(one, { data: before })
    }
  }

  return {
    api,
    item,
    load,
    set,
    peek: (url) => items.get(url)?.state.data,
    /**
     * The usual way to change something: guess(data) is shown at once, send() tells the server,
     * settle(data, answer) puts the real answer in. If the server refuses, the guess is taken back and the error goes on.
     */
    async change(url, { guess, send, settle }) {
      const one = item(url)
      const back = guess && one.state.data !== undefined ? set(url, guess) : null
      const job = send()
      one.writes.add(job)
      try {
        const answer = await job
        if (settle && one.state.data !== undefined) set(url, (data) => settle(data, answer))
        return answer
      } catch (error) {
        back?.()
        throw error
      } finally {
        one.writes.delete(job)
      }
    },
    /** Asks again for everything on the screen whose address starts with one of these. */
    refresh(...starts) {
      for (const one of items.values())
        if (starts.some((s) => one.url.startsWith(s))) {
          if (one.users.size) load(one.url)
          else one.at = 0
        }
    },
    wake(older) {
      for (const one of items.values()) if (one.users.size && Date.now() - one.at > older) load(one.url)
    },
    clear() {
      items.clear()
    },
  }
}

export const DataContext = createContext(null)
export const useStore = () => useContext(DataContext)

const EMPTY = { data: undefined, error: null, loading: false }

/**
 * const { data, error, loading, load, set } = useData('/api/tasks')
 * url null: nothing is asked. stale: how old an answer may be when a place opens, every: asks again by the clock.
 */
export function useData(url, { stale = 15000, every = 0 } = {}) {
  const store = useStore()
  const subscribe = useCallback(
    (fn) => {
      if (!url) return () => {}
      const one = store.item(url)
      one.users.add(fn)
      return () => one.users.delete(fn)
    },
    [store, url],
  )
  const read = () => (url ? store.item(url).state : EMPTY)
  const state = useSyncExternalStore(subscribe, read, () => EMPTY)
  useEffect(() => {
    if (!url) return
    const one = store.item(url)
    if (!one.at || Date.now() - one.at > stale) store.load(url)
    if (!every) return
    const timer = setInterval(() => !document.hidden && store.load(url), every)
    return () => clearInterval(timer)
  }, [store, url, stale, every])
  const load = useCallback(() => (url ? store.load(url) : null), [store, url])
  const set = useCallback((change) => (url ? store.set(url, change) : () => {}), [store, url])
  return useMemo(() => ({ ...state, load, set }), [state, load, set])
}
