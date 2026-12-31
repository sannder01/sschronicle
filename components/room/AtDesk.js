'use client'
// Around every page of the site. By itself it is nothing at all, but when the 3D room is alive behind
// the page, the site sits on the monitor of that room (desk.js).
import { useEffect, useLayoutEffect, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { keptRoom, seatPage, stayAtDesk } from './desk'

export default function AtDesk({ children }) {
  const page = useRef(null),
    router = useRouter(),
    path = usePathname()
  useLayoutEffect(() => {
    if (!keptRoom()) return undefined
    router.prefetch('/room')
    return seatPage(page.current, () => router.push('/room'))
  }, [router])
  // the router scrolls the window, and here the page itself scrolls
  useEffect(() => {
    if (!keptRoom()) return
    page.current.scrollTop = 0
    stayAtDesk()
  }, [path])
  return (
    <div ref={page} className="desk-page">
      {children}
    </div>
  )
}
