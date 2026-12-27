'use client'
import dynamic from 'next/dynamic'

const LandingPage = dynamic(() => import('./LandingPage'))

export default function Landing() {
  return <LandingPage />
}
