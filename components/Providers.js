'use client'
import { usePathname } from 'next/navigation'
import { SessionProvider } from 'next-auth/react'

export default function Providers({ children }) {
  // the trial page of the matter style asks the server for nothing, the session included
  if (usePathname() === '/matter-demo') return children
  return <SessionProvider>{children}</SessionProvider>
}
