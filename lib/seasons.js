// Seasons of the Progress page. A season is a stretch of the study year with its own rank,
// which starts from the first one again; the XP of all time and the relics stay.
import { daysBetween } from './dates.js'

const PARTS = [
  { key: 'spring', from: '01-01', to: '05-31', ru: 'Весна', en: 'Spring' },
  { key: 'summer', from: '06-01', to: '08-31', ru: 'Лето', en: 'Summer' },
  { key: 'autumn', from: '09-01', to: '12-31', ru: 'Осень', en: 'Autumn' },
]

export function seasonOf(day) {
  const year = day.slice(0, 4),
    rest = day.slice(5)
  const part = PARTS.find(({ from, to }) => rest >= from && rest <= to)
  return {
    id: `${year}-${part.key}`,
    ru: `${part.ru} ${year}`,
    en: `${part.en} ${year}`,
    start: `${year}-${part.from}`,
    end: `${year}-${part.to}`,
  }
}

/**
 * days: [{day, xp}] of all time. Returns the current season with its XP and days left, and
 * the finished ones that had any XP, newest first.
 */
export function seasonHistory(days, today) {
  const xp = new Map()
  for (const entry of days) {
    const { id } = seasonOf(entry.day)
    xp.set(id, (xp.get(id) || 0) + entry.xp)
  }
  const now = seasonOf(today)
  const past = [...new Map(days.map(({ day }) => [seasonOf(day).id, seasonOf(day)])).values()]
    .filter((season) => season.end < now.start && xp.get(season.id) > 0)
    .sort((a, b) => b.start.localeCompare(a.start))
    .map((season) => ({ ...season, xp: xp.get(season.id) }))
  return {
    current: { ...now, xp: xp.get(now.id) || 0, days_left: daysBetween(today, now.end) },
    past,
  }
}
