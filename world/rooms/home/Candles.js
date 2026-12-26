'use client'
// Habits of the day are candles on the magic circle. A lit one feeds it.
import { useMemo } from 'react'
import { hash } from '../../engine/math'
import { useRouter } from '../../ui/router'
import { Flames, Light, Spot } from '../../ui/scene'
import { sound } from '../../ui/sound'
import { Prop, shape } from '../../ui/things'
import { useWorld } from '../../ui/World'
import { floor } from './ring'

const KINDS = ['candle-short', 'candle-tall', 'candle-votive']
const TALL = { 'candle-short': 84, 'candle-tall': 116, 'candle-votive': 70 }
const WICK = { 'candle-short': 0.95, 'candle-tall': 0.96, 'candle-votive': 0.9 }

/** Where candles stand: on the near arc of the golden ring, or in rows for a tall screen. */
function stand(n, tall) {
  if (tall) return Array.from({ length: n }, (_, i) => [296 + (i % 4) * 166, i < 4 ? 1110 : 1245, 0.86])
  const wide = Math.min(58, 11.5 * (n - 1))
  return Array.from({ length: n }, (_, i) => {
    const a = ((270 + (n > 1 ? -wide + (i * 2 * wide) / (n - 1) : 0)) * Math.PI) / 180
    return floor(Math.cos(a), Math.sin(a))
  })
}

export function Candles({ habits, tall }) {
  const { t } = useWorld()
  const router = useRouter()
  const today = habits.list.filter((h) => h.scheduled_today)
  const max = tall ? 8 : 11
  const seen = today.length > max ? today.slice(0, max - 1) : today
  const spots = useMemo(() => stand(Math.min(today.length, max), tall), [today.length, max, tall])
  const lit = today.filter((h) => h.done_today).length
  const candles = seen.map((habit, i) => {
    const kind = KINDS[hash(habit.id) % 3]
    const [x, y, k] = spots[i]
    return { habit, kind, x, y, k, h: TALL[kind] * k }
  })
  if (!today.length) return null
  return (
    <>
      <Flames list={candles.map(({ kind, x, y, k, h }) => ({ at: [x, y - h * WICK[kind]], size: [24 * k, 54 * k] }))} heat={0} heats={candles.map(({ habit }) => (habit.done_today ? 1 : 0))} halo={1.9} />
      <Light at={[1344, 1330]} near={1.75} reach={1150} color={[1, 0.62, 0.28]} kind="candle" power={(0.55 * lit) / today.length} />
      {candles.map(({ habit, kind, x, y, k, h }) => (
        <Spot
          key={habit.id}
          as="button"
          rect={[x - 78 * k, y - h - 14, x + 78 * k, y + 64 * k]}
          near={1.7}
          className="votive"
          aria-pressed={!!habit.done_today}
          data-lit={!!habit.done_today}
          title={habit.name}
          onClick={(e) => {
            sound.play(habit.done_today ? 'press' : 'flame')
            habits.mark(habit, habits.today, !habit.done_today, e.currentTarget)
          }}
        >
          <Prop name={kind} style={{ height: `calc(${h}px * var(--s))`, width: `calc(${h * shape(kind)}px * var(--s))` }} />
          <span>{habit.name}</span>
        </Spot>
      ))}
      {today.length > max && (
        <Spot as="a" href={router.href('/app/habits')} rect={[spots[max - 1][0] - 70, spots[max - 1][1] - 60, spots[max - 1][0] + 70, spots[max - 1][1] + 50]} near={1.7} className="votive votive-more">
          <span>{t(`и ещё ${today.length - seen.length}`, `and ${today.length - seen.length} more`)}</span>
        </Spot>
      )}
    </>
  )
}
