import { STATS, STAT_INFO } from '@/lib/quests'

const SIZE = 280,
  C = SIZE / 2,
  R = 92

const point = (i, r) => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / STATS.length
  return [C + r * Math.cos(a), C + r * Math.sin(a)]
}
const polygon = (values) => values.map((r, i) => point(i, r).join(',')).join(' ')

/** A hexagon of the six stats, scaled to the strongest one (at least level 5). */
export default function StatRadar({ stats, t }) {
  const levels = STATS.map((s) => stats[s].level - 1 + stats[s].progress)
  const max = Math.max(5, Math.ceil(Math.max(...levels)))
  const shape = levels.map((v) => Math.max(0.06, v / max) * R)
  return (
    <svg
      className="stat-radar"
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="img"
      aria-label={STATS.map((s) => `${t(STAT_INFO[s].ru, STAT_INFO[s].en)} ${stats[s].level}`).join(
        ', ',
      )}
    >
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} className="radar-grid" points={polygon(STATS.map(() => R * f))} />
      ))}
      {STATS.map((s, i) => {
        const [x, y] = point(i, R)
        return <line key={s} className="radar-axis" x1={C} y1={C} x2={x} y2={y} />
      })}
      <polygon className="radar-shape" points={polygon(shape)} />
      {shape.map((r, i) => {
        const [x, y] = point(i, r)
        return <circle key={i} className="radar-dot" cx={x} cy={y} r="3.5" />
      })}
      {STATS.map((s, i) => {
        const [x, y] = point(i, R + 24)
        return (
          <text
            key={s}
            x={x}
            y={y - 7}
            className="radar-label"
            textAnchor="middle"
            dominantBaseline="middle"
          >
            <tspan>{t(STAT_INFO[s].ru, STAT_INFO[s].en)}</tspan>
            <tspan x={x} dy="14" className="radar-level">
              {stats[s].level}
            </tspan>
          </text>
        )
      })}
    </svg>
  )
}
