'use client'
// The scene of the signed-in app: which form stands behind the page right now.
import { usePathname } from 'next/navigation'
import { useEffect, useReducer, useState } from 'react'
import { useApp } from '../AppContext'
import { siteForPath } from '../sites'
import MatterCanvas from './MatterCanvas'
import { headFor, listen, matterState } from './store'

export default function MatterScene() {
  const pathname = usePathname(),
    { theme } = useApp(),
    here = siteForPath(pathname).key,
    [heading, setHeading] = useState(null),
    [, refresh] = useReducer((n) => n + 1, 0)

  useEffect(
    () =>
      listen((event) => {
        if (event.type === 'head') setHeading(event.section)
        else if (event.type === 'data' || event.type === 'overlay') refresh()
      }),
    [],
  )
  // a new page has arrived: from here on it speaks for itself
  useEffect(() => setHeading(null), [pathname])

  // a link is pressed: the matter sets off at once, the page catches up with it
  useEffect(() => {
    let back = 0
    const onClick = (event) => {
      if (event.defaultPrevented && !event.target.closest?.('a')) return
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = event.target.closest?.('a[href]')
      if (!link || link.target === '_blank' || link.origin !== location.origin) return
      if (!link.pathname.startsWith('/app') || link.pathname === location.pathname) return
      headFor(siteForPath(link.pathname).key)
      clearTimeout(back)
      back = setTimeout(() => headFor(null), 6000)
    }
    document.addEventListener('click', onClick, true)
    return () => {
      clearTimeout(back)
      document.removeEventListener('click', onClick, true)
    }
  }, [])

  const { overlay, data } = matterState(),
    section = overlay?.light || heading || here,
    form = overlay?.name || heading || here
  return (
    <MatterCanvas
      section={section}
      form={form}
      data={overlay?.data || data[form] || null}
      theme={theme}
    />
  )
}
