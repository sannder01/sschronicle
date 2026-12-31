'use client'
// What every part of the world knows: whose it is, in what language, what day it is, how to say and to ask.
// It is a file of its own so that a single thing can be taken out of the world without all the places.
import { createContext, useContext, useEffect, useState } from 'react'
import { todayInZone } from '@/lib/dates'

export const WorldContext = createContext(null)
/** { user, profile, settings, save, lang, t, today, timezone, api, demo, say, ask, cheer } */
export const useWorld = () => useContext(WorldContext)

export function useToday(timezone) {
  const [today, setToday] = useState(() => todayInZone(timezone))
  useEffect(() => {
    const read = () => setToday(todayInZone(timezone))
    read()
    const timer = setInterval(read, 20000)
    return () => clearInterval(timer)
  }, [timezone])
  return today
}
