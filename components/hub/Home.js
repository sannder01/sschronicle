'use client'
import dynamic from 'next/dynamic'
import { useApp } from '../AppContext'
import HubPage from './HubPage'

// the matter style has its own Home; the others share the board of widgets
const MatterHome = dynamic(() => import('../matter/MatterHome'))

export default function Home() {
  const { style } = useApp()
  return style === 'matter' ? <MatterHome /> : <HubPage />
}
