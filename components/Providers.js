'use client'
import { usePathname } from 'next/navigation'
import { SessionProvider } from 'next-auth/react'

export default function Providers({ children }) {
  // open demo pages ask the server for nothing, the session included
  const path = usePathname()
  if (path === '/world-demo' || path?.startsWith('/world-demo/')) return children
  return <SessionProvider>{children}</SessionProvider>
}
