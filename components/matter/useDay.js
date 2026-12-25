'use client'
import { useEffect, useState } from 'react'
import { api } from '@/lib/client'
import { todayInZone } from '../schedule/timetable-shape'

// the week's timetable, shared by Home and the board, asked again after five minutes
let cache = null
async function load() {
  if (cache && Date.now() - cache.at < 300000) return cache.entries
  const entries = await api('/api/timetable')
  cache = { entries, at: Date.now() }
  return entries
}

/** What is on right now, what comes next today and the next class of the week. */
export function readDay(entries, now) {
  const today = entries
      .filter((entry) => entry.weekday === now.weekday)
      .sort((a, b) => a.start_min - b.start_min),
    current = today.filter((e) => e.start_min <= now.minutes && now.minutes < e.end_min).pop(),
    next = today.find((e) => e.start_min > now.minutes),
    away = (e) => {
      const days = (e.weekday - now.weekday + 7) % 7
      return days === 0 && e.start_min <= now.minutes ? 7 : days
    },
    lesson = entries
      .filter((entry) => entry.kind === 'study')
      .map((entry) => ({ entry, days: away(entry) }))
      .sort((a, b) => a.days - b.days || a.entry.start_min - b.entry.start_min)[0]
  return { today, current: current || null, next: next || null, lesson: lesson || null }
}

export function useDay(zone) {
  const [entries, setEntries] = useState(cache?.entries || null),
    [now, setNow] = useState(() => todayInZone(zone))
  useEffect(() => {
    let alive = true
    load()
      .then((list) => alive && setEntries(list))
      .catch(() => alive && setEntries((list) => list || []))
    const tick = () => setNow(todayInZone(zone))
    tick()
    const timer = setInterval(tick, 20000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [zone])
  return { entries, now, ...(entries ? readDay(entries, now) : {}) }
}
