'use client'
import { useMemo } from 'react'
import { useRouter } from '../ui/router'
import { useNow, useWorld } from '../ui/World'

/** When the sun rises and sets on this day, in minutes, for a middle northern land. */
export function sun(day) {
  const n = (Date.parse(day) - Date.parse(`${day.slice(0, 4)}-01-01`)) / 86400000 + 1
  const tilt = ((23.44 * Math.PI) / 180) * Math.sin((2 * Math.PI * (n - 81)) / 365)
  const half = (Math.acos(-Math.tan((50 * Math.PI) / 180) * Math.tan(tilt)) * 720) / Math.PI
  return { rise: Math.round(760 - half), set: Math.round(760 + half) }
}

const TIMES = ['night', 'dawn', 'day', 'dusk']
const SEASONS = ['winter', 'spring', 'summer', 'autumn']

/**
 * What is outside: { time: 'night' | 'dawn' | 'day' | 'dusk', season, rise, set, dark }.
 * The open page may ask for another hour: ?time=night&season=spring
 */
export function useSky() {
  const { today, demo } = useWorld()
  const { minutes } = useNow()
  const { params } = useRouter()
  const asked = demo ? `${params.get('time')} ${params.get('season')}` : ''
  return useMemo(() => {
    const { rise, set } = sun(today)
    const [time, season] = asked.split(' ')
    const now = minutes < rise - 45 || minutes >= set + 50 ? 'night' : minutes < rise + 50 ? 'dawn' : minutes < set - 55 ? 'day' : 'dusk'
    const own = TIMES.includes(time) ? time : now
    return { time: own, season: SEASONS.includes(season) ? season : SEASONS[Math.floor((Number(today.slice(5, 7)) % 12) / 3)], rise, set, dark: own === 'night' }
  }, [today, minutes, asked])
}
