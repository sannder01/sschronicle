// What each space tells the scene: plain numbers made from its records. No texts, no React.
import { addDays } from '../../lib/dates.js'
import { isScheduled } from '../../lib/habits.js'

/** Habits: the share of the day's habits that were kept, oldest day first; null is a day off. */
export function habitWave(habits, days = 35) {
  if (!habits.length) return { days: [], now: 0 }
  const today = habits[0].today,
    kept = habits.map(
      (habit) => new Set(habit.logs.filter((log) => log.completed).map((log) => log.logged_at)),
    )
  const share = (day) => {
    let planned = 0,
      done = 0
    habits.forEach((habit, i) => {
      if (day < habit.start_date || !isScheduled(habit, day)) return
      planned++
      if (kept[i].has(day)) done++
    })
    return planned ? Math.round((done / planned) * 100) / 100 : null
  }
  const list = Array.from({ length: days }, (_, i) => share(addDays(today, i - days + 1)))
  return { days: list, now: list[days - 1] ?? 0 }
}

const two = (n) => String(n).padStart(2, '0')
/**
 * Schedule: when the next thing starts and how long until then. Two days and more are told in
 * days, one digit. next: { start_min }, days: whole days until its date.
 */
export function boardRows(next, days, minutes) {
  if (!next) return [{ text: `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`, hot: true }]
  const left = days * 1440 + next.start_min - minutes,
    start = `${two(Math.floor(next.start_min / 60))}:${two(next.start_min % 60)}`
  return [
    { text: start },
    {
      text: left >= 2880 ? String(days) : `${Math.floor(left / 60)}:${two(left % 60)}`,
      hot: true,
      inDays: left >= 2880,
    },
  ]
}

/** Calendar: how much waits on every day shown. Finished tasks weigh less. */
export function monthRelief(days, { month, today, tasksOn, entriesOn }) {
  return {
    days: days.map((day) => ({
      load:
        tasksOn(day).reduce((sum, task) => sum + (task.completed ? 0.3 : 1), 0) +
        entriesOn(day) * 0.45,
      out: day.slice(0, 7) !== month.slice(0, 7),
      today: day === today,
    })),
  }
}

/** Diary: how far into the year the open day is, and whether it has anything written. */
export function diaryBook(day, written) {
  const year = Number(day.slice(0, 4)),
    from = Date.UTC(year, 0, 1),
    gone = Math.round((Date.parse(`${day}T00:00:00Z`) - from) / 864e5)
  return { share: Math.round((gone / 365) * 100) / 100, written, turn: gone % 2 }
}

const STAR = { mastered: 'done', learning: 'now', review: 'now' }
/**
 * Learning, one map: its topics where the map puts them, and what leads to what. A topic is
 * "next" when everything before it is mastered.
 */
export function mapStars(nodes, edges, places) {
  const state = new Map(nodes.map((node) => [node.id, node.status])),
    links = edges.map((edge) => [edge.from_id, edge.to_id])
  for (const node of nodes)
    if (node.parent_id != null && state.has(node.parent_id)) links.push([node.parent_id, node.id])
  const ready = (id) =>
    edges.every((edge) => edge.to_id !== id || state.get(edge.from_id) === 'mastered')
  const at = nodes.map((node) => places.get(node.id) || { x: 0, y: 0 }),
    span = (axis) => Math.max(...at.map((p) => p[axis])) - Math.min(...at.map((p) => p[axis])),
    // topics without links stand in one column on the map; a sky needs them side by side
    pillar = nodes.length > 2 && span('x') * 3 < span('y')
  return {
    stars: nodes.map((node, i) => ({
      id: node.id,
      x: pillar ? at[i].y : at[i].x,
      y: pillar ? wander(i) * 190 : at[i].y * 1.4,
      state: STAR[node.status] || (ready(node.id) ? 'next' : 'wait'),
    })),
    links,
  }
}
const wander = (i, m = 0) => Math.sin(i * 1.9 + m * 2.3) * 0.42 + Math.sin(i * 0.7 + m) * 0.2

/** Learning, all maps: every map is a row of stars, as many shine as topics are mastered. */
export function skyStars(maps) {
  const stars = [],
    links = []
  let id = 0
  maps.slice(0, 9).forEach((map, m) => {
    const total = Math.min(16, map.stats?.nodes || 0),
      scale = total / Math.max(1, map.stats?.nodes || 0),
      done = Math.round((map.stats?.mastered || 0) * scale)
    let before = 0
    for (let i = 0; i < total; i++) {
      id++
      stars.push({
        id,
        x: i + (m % 2) * 0.5 + Math.sin(i * 5.1 + m) * 0.25,
        y: m * 1.35 + wander(i, m),
        state: i < done ? 'done' : i === done ? 'next' : 'wait',
      })
      if (before) links.push([before, id])
      before = id
    }
  })
  return { stars, links }
}
