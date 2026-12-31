'use client'
import { createContext, useContext, useMemo, useSyncExternalStore } from 'react'
import { placeByKey, placeFor } from '../data/places'

export const RouterContext = createContext(null)
const EVENT = 'chronicle:world-go'

const subscribe = (fn) => {
  window.addEventListener('popstate', fn)
  window.addEventListener('hashchange', fn)
  window.addEventListener(EVENT, fn)
  return () => {
    window.removeEventListener('popstate', fn)
    window.removeEventListener('hashchange', fn)
    window.removeEventListener(EVENT, fn)
  }
}

/** Where the last press was: the next place opens from there. */
export const origin = { x: 0.5, y: 0.5, at: 0 }

/**
 * Addresses of the world. `base` is '' for the real site and '/world-demo' for the open one:
 * places always speak of '/app/...', the router translates.
 */
export function Router({ base = '', first, children }) {
  const url = useSyncExternalStore(
    subscribe,
    () => location.pathname + location.search + location.hash,
    () => first,
  )
  const value = useMemo(() => {
    const out = (target) => {
      const address = target.startsWith('/') ? target : (placeByKey[target]?.path ?? '/app')
      return base && address.startsWith('/app') ? base + address.slice(4) || base : address
    }
    const own = base ? url.replace(base, '/app') : url
    const cut = own.search(/[?#]/)
    const path = cut < 0 ? own : own.slice(0, cut)
    const rest = cut < 0 ? '' : own.slice(cut)
    const hash = rest.includes('#') ? rest.slice(rest.indexOf('#') + 1) : ''
    const search = rest.startsWith('?') ? rest.slice(1).split('#')[0] : ''
    const change = (kind) => (target) => {
      const next = out(target)
      if (next === location.pathname + location.search + location.hash) return
      history[kind](null, '', next)
      window.dispatchEvent(new Event(EVENT))
    }
    return {
      base,
      path,
      hash,
      params: new URLSearchParams(search),
      place: placeFor(path),
      href: out,
      /** go('tasks'), go('/app/notes?note=7') */
      go: change('pushState'),
      /** The same without a step for the «back» button. */
      swap: change('replaceState'),
    }
  }, [url, base])
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>
}

export const useRouter = () => useContext(RouterContext)
