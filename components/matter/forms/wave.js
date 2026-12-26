import { Builder, clamp, euler, random, TONE } from './builder.js'

/** A smooth line through evenly spaced values. */
function curve(values, t) {
  const at = clamp(t, 0, values.length - 1),
    i = Math.floor(at),
    f = at - i,
    v = (k) => values[clamp(k, 0, values.length - 1)],
    [a, b, c, d] = [v(i - 1), v(i), v(i + 1), v(i + 2)]
  return (
    0.5 *
    (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)
  )
}

/**
 * Habits. The sea of the last weeks: one stretch of water for every day, high where the day's
 * habits were kept, a trough where they were not. The day today is the coloured crest near the
 * right shore; it rises with every mark.
 * days: shares 0..1, oldest first, null when nothing was planned; the last one is today.
 */
export default function wave(count, { days = [], now = 0, narrow = false } = {}) {
  const rand = random(23),
    build = new Builder(count),
    known = (days.length ? days : Array(28).fill(null)).slice(narrow ? -13 : 0),
    NZ = Math.max(12, Math.round(Math.sqrt(count / (narrow ? 1.75 : 3.3)))),
    NX = Math.floor(count / NZ),
    shore = 0.17, // the part of the sea that has not happened yet
    perDay = (NX * (1 - shore)) / known.length,
    high = NX * (narrow ? 0.15 : 0.105)
  // a day without plans is calm water; a missed one goes under
  const heights = known.map((share) => (share == null ? 0.18 : share * 1.2 - 0.34)),
    // water has no cliffs: a day leans on its neighbours, today stands on its own
    soft = heights.map((h, i) =>
      i === heights.length - 1 ? h : (h * 2 + (heights[i - 1] ?? h) + (heights[i + 1] ?? h)) / 4,
    ),
    levels = [soft[0], ...soft, 0.05, 0]
  const surface = (x, z) => {
    const depth = z / NZ - 0.5,
      day = (x + depth * NX * 0.2) / perDay + 0.5,
      // the crest is highest in the middle of the band and dies out at its far edge
      along = Math.cos(depth * 2.4) * (0.82 + 0.18 * Math.sin(z * 0.5 + x * 0.09)),
      late = clamp((day - known.length - 0.5) / 2.4)
    return (
      curve(levels, day) * high * along * (1 - late * 0.7) +
      Math.sin(x * 0.31 + z * 0.52) * 0.28 +
      Math.sin(x * 0.13 - z * 0.33) * 0.36
    )
  }
  for (let i = 0; i < NX; i++)
    for (let j = 0; j < NZ; j++) {
      const y = surface(i, j),
        sx = surface(i + 0.5, j) - surface(i - 0.5, j),
        sz = surface(i, j + 0.5) - surface(i, j - 0.5),
        day = Math.floor((i + (j / NZ - 0.5) * NX * 0.2) / perDay),
        today = day === known.length - 1,
        lit = today && (j + 0.5) / NZ > 1 - clamp(now),
        future = day >= known.length,
        side = future ? 0.5 - 0.2 * rand() : 0.93
      build.add(i - NX / 2, y, j - NZ / 2, {
        // steep water stretches its cubes, so no holes open between them
        s: [
          side * Math.min(2.6, Math.hypot(1, sx)),
          side * 0.8,
          side * Math.min(2.2, Math.hypot(1, sz)),
        ],
        q: euler(-Math.atan(sz), 0, Math.atan(sx)),
        tone: lit ? TONE.ACCENT : today ? 0.16 : 0,
        delay: (i / NX) * 0.85 + rand() * 0.12,
        shade: clamp(0.62 + y / (high * 1.6), 0.35, 1),
      })
    }
  return build.finish({
    keep: true,
    view: { yaw: 0.16, pitch: 0.3, fov: 16, pad: 1, fit: 'wide', sway: 0.5 },
    live: { kind: 'wave', amount: 0.09 },
  })
}
