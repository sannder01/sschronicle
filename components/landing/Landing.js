'use client'
// Each look of the sign-in page is downloaded only by those who see it.
import dynamic from 'next/dynamic'

const LandingPage = dynamic(() => import('./LandingPage'))
const MatterLanding = dynamic(() => import('./MatterLanding'))

export default function Landing({ matter }) {
  return matter ? <MatterLanding /> : <LandingPage />
}
