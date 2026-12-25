import { Builder, clamp, random, turn, TONE } from './builder.js'
import { shell, TILT } from './crystal.js'

export const COLUMNS = ['overdue', 'today', 'tomorrow', 'later', 'free']

/** How big the small crystal of finished work is: what is done today makes it grow. */
const keep = (done) => (done < 1 ? 1 : done < 4 ? 2 : done < 9 ? 3 : 4)

/**
 * Tasks. Every open task is a plate lying on the grid: columns are days (late, today,
 * tomorrow, later, no date), a thicker plate matters more. Late and today's ones are coloured.
 * What is done today has been carried to the small crystal at the back.
 * tasks: [{ id, column, weight 1..3, hot }]
 */
export default function tiles(count, { tasks = [], done = 0 } = {}) {
  const rand = random(11),
    build = new Builder(count),
    lanes = COLUMNS.map((_, i) => tasks.filter((task) => task.column === i)),
    longest = Math.max(0, ...lanes.map((lane) => lane.length)),
    rows = clamp(longest + 2, 8, 12),
    crystal = shell([{ x: 0, y: 0, z: 0, a: keep(done), b: keep(done), c: keep(done) }]),
    // the more places, the smaller a plate, so the grid always has the same size
    places = COLUMNS.length * rows + tasks.length * 1.8,
    D = clamp(Math.floor(Math.sqrt((count - crystal.length) / places / 1.45)), 2, 6),
    W = Math.max(3, Math.round(D * 1.45)),
    gap = 0.9,
    stepX = W + gap,
    stepZ = D + gap,
    x0 = -((COLUMNS.length - 1) * stepX) / 2,
    z0 = -((rows - 1) * stepZ) / 2,
    plate = (cx, cz, y, options) => {
      for (let i = 0; i < W; i++)
        for (let j = 0; j < D; j++)
          build.add(cx + i - (W - 1) / 2, y, cz + j - (D - 1) / 2, options())
    }
  // the grid: a shallow nest for every place
  for (let c = 0; c < COLUMNS.length; c++)
    for (let r = 0; r < rows; r++)
      plate(x0 + c * stepX, z0 + r * stepZ, 0, () => ({
        s: [0.93, 0.22, 0.93],
        delay: 0.1 + 0.1 * c + 0.2 * rand(),
      }))
  lanes.forEach((lane, c) =>
    lane.forEach((task, n) => {
      const r = n % rows,
        pile = Math.floor(n / rows)
      for (let h = 0; h < clamp(task.weight || 1, 1, 3); h++)
        plate(x0 + c * stepX, z0 + r * stepZ, 0.6 + h * 0.96 + pile * 3, () => ({
          s: 0.95,
          tone: task.hot ? TONE.ACCENT : 0,
          group: task.id,
          delay: 0.1 + 0.5 * rand(),
        }))
    }),
  )
  const half = keep(done)
  for (const cell of crystal) {
    const [x, y, z] = turn(TILT, ...cell)
    build.add(x - x0 - stepX * 0.1, y + half * 1.35 + 0.4, z + z0 - stepZ * 0.7 - half * 1.2, {
      q: TILT,
      group: -1,
      delay: 0.5 + 0.4 * rand(),
    })
  }
  build.shade(1.5, 0.5, 15)
  return build.finish({
    floor: -0.12,
    view: { yaw: 0.46, pitch: 0.82, fov: 14, pad: 1.02 },
    pickMove: [0, 1.7, 0],
    live: { kind: 'none', amount: 0 },
  })
}
