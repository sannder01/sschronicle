'use client'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { OPEN_SEARCH } from '../search'

// the palette's code loads the first time someone opens it
const CommandPalette = dynamic(() => import('./CommandPalette'), { ssr: false })

/** Ctrl+K (Cmd+K on a Mac) or any "open search" request opens quick search, anywhere in the app */
export default function CommandHost() {
  const [open, setOpen] = useState(false),
    pathname = usePathname()
  useEffect(() => {
    const onKey = (event) => {
      // an editor that already used the shortcut (a link, say) keeps it
      if (event.defaultPrevented || event.altKey || event.shiftKey) return
      if (!(event.ctrlKey || event.metaKey) || event.code !== 'KeyK') return
      event.preventDefault()
      setOpen((value) => !value)
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_SEARCH, onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(OPEN_SEARCH, onOpen)
    }
  }, [])
  useEffect(() => setOpen(false), [pathname])
  return open ? <CommandPalette onClose={() => setOpen(false)} /> : null
}
