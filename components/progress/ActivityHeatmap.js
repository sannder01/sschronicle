import { addDays, displayDate, weekday } from '@/lib/dates'

export const WEEKS = 53
export function heatLevel(xp) {
  if (!xp) return 0
  if (xp < 30) return 1
  if (xp < 80) return 2
  if (xp < 150) return 3
  return 4
}

/** A year of days on one grid: a column a week, Monday on top, months above. */
export default function ActivityHeatmap({ activity, today, selected, onSelect, language, t }) {
  const byDay = new Map(activity.map((d) => [d.day, d]))
  const start = addDays(today, -weekday(today) - (WEEKS - 1) * 7)
  const names = t('Пн,,Ср,,Пт,,', 'Mon,,Wed,,Fri,,').split(',')
  const cells = [],
    months = []
  for (let w = 0; w < WEEKS; w++) {
    for (let d = 0; d < 7; d++) {
      const day = addDays(start, w * 7 + d)
      if (day.endsWith('-01') && w < WEEKS - 2)
        months.push(
          <span key={day} className="heatmap-month" style={{ gridColumn: w + 2 }}>
            {displayDate(day, language, { month: 'short', day: undefined })}
          </span>,
        )
      const entry = byDay.get(day),
        future = day > today
      cells.push(
        <button
          key={day}
          type="button"
          role="gridcell"
          style={{ gridColumn: w + 2, gridRow: d + 2 }}
          className={`heat-cell level-${heatLevel(entry?.xp)}${day === today ? ' today' : ''}${day === selected ? ' selected' : ''}`}
          disabled={future}
          onClick={() => onSelect(day)}
          aria-label={`${displayDate(day, language, { weekday: 'short' })}: ${entry?.xp || 0} XP`}
          title={`${displayDate(day, language)} · ${entry?.xp || 0} XP`}
        />,
      )
    }
  }
  return (
    <div className="heatmap">
      <div
        className="heatmap-grid"
        role="grid"
        aria-label={t('Активность по дням', 'Activity by day')}
      >
        {months}
        {names.map((n, i) =>
          n ? (
            <span key={i} className="heatmap-weekday" style={{ gridRow: i + 2 }} aria-hidden="true">
              {n}
            </span>
          ) : null,
        )}
        {cells}
      </div>
      <div className="heatmap-legend" aria-hidden="true">
        <span>{t('Меньше', 'Less')}</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <i key={l} className={`heat-cell level-${l}`} />
        ))}
        <span>{t('Больше', 'More')}</span>
      </div>
    </div>
  )
}
