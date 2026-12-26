// The colours of the space you are in live on <html>, so dialogs and toasts outside the page
// have them too. The first paint gets them from rootLookScript() in looks.js.
import { useEffect } from 'react'
import { siteForPath } from '../sites'
import { lookVars } from './looks'
import { listen } from './store'

export function paintRoot(key) {
  const root = document.documentElement
  for (const [name, value] of Object.entries(lookVars(key))) root.style.setProperty(name, value)
}

/** Keeps the root's colours on the space the person is in, or is already heading for. */
export function useMatterLook(on, pathname) {
  useEffect(() => {
    if (!on) return
    const here = siteForPath(pathname).key
    paintRoot(here)
    const unlisten = listen((event) => {
      if (event.type === 'head') paintRoot(event.section || here)
    })
    return unlisten
  }, [on, pathname])
  useEffect(() => {
    if (!on) return
    return () => {
      for (const name of Object.keys(lookVars('home')))
        document.documentElement.style.removeProperty(name)
    }
  }, [on])
}
