import { Builder, clamp, random, TONE } from './builder.js'

const HIGH = 40
const NECK = 27
const radius = (y) => {
  if (y > NECK) return 4.6
  if (y < 2.4) return 15.4 - (2.4 - y) * 0.9
  return 15.4 - ((y - 2.4) / (NECK - 2.4)) ** 0.94 * 10.8
}

/**
 * Lab. A flask: the glass is only dots, the liquid is solid. level: 0..1 how full it is,
 * bubbles: one for each experiment that is still going.
 */
export default function flask(count, { level = 0.4, bubbles = 3 } = {}) {
  const rand = random(83),
    build = new Builder(count),
    cell = count >= 3500 ? 1.12 : count >= 2300 ? 1.45 : count >= 1300 ? 1.85 : 2.45,
    top = 3 + clamp(level) * (NECK - 8),
    rows = Math.round(top / cell)
  // the liquid: only the cubes somebody can see
  for (let j = 0; j < rows; j++) {
    const y = (j + 0.5) * cell + 0.8,
      r = radius(y) - 1.1,
      last = j === rows - 1,
      n = Math.ceil(r / cell)
    for (let a = -n; a <= n; a++)
      for (let b = -n; b <= n; b++) {
        const d = Math.hypot(a, b) * cell
        if (d > r || (!last && d < r - cell * 1.5) || build.left < count * 0.22) continue
        build.add(a * cell, y, b * cell, {
          s: cell * 0.95,
          tone: last ? TONE.LIT : 0.74 + 0.26 * (j / rows),
          shade: last ? 1 : 0.55 + 0.45 * (j / rows),
          delay: clamp((j / rows) * 0.6 + rand() * 0.3),
        })
      }
  }
  for (let i = 0; i < Math.min(14, bubbles); i++) {
    const y = top + 2.4 + i * 1.7 + rand(),
      r = Math.min(y > NECK ? 2.4 : radius(y) * 0.45, 5),
      turn = i * 2.4
    build.add(Math.cos(turn) * r, y, Math.sin(turn) * r, {
      s: 1.5 - i * 0.05,
      tone: TONE.LIT,
      group: 1,
      delay: 0.7,
    })
  }
  // the rim and the foot are whole rings
  for (const [y, r, s] of [
    [HIGH, 5.6, 0.95],
    [0.5, 14.6, 0.8],
  ]) {
    const n = Math.round((Math.PI * 2 * r) / (s * 1.06))
    for (let i = 0; i < n; i++) {
      const turn = (i / n) * Math.PI * 2
      build.add(Math.cos(turn) * r, y, Math.sin(turn) * r, { s, shade: 0.95 })
    }
  }
  // the glass: as many even dots as are left
  const glass = Math.max(40, build.left - 4),
    steps = 400
  let area = 0
  for (let i = 0; i < steps; i++) area += radius(((i + 0.5) / steps) * HIGH)
  let gone = 0,
    placed = 0
  for (let i = 0; i < steps && placed < glass; i++) {
    const y = ((i + 0.5) / steps) * HIGH
    gone += (radius(y) / area) * glass
    while (placed < gone && placed < glass) {
      // the golden angle spreads the dots without rows
      const turn = placed * 2.39996
      build.add(Math.cos(turn) * radius(y), y, Math.sin(turn) * radius(y), { s: 0.3 })
      placed++
    }
  }
  return build.finish({
    floor: 0,
    view: { yaw: 0.5, pitch: 0.26, fov: 22, pad: 1.05 },
    live: { kind: 'liquid', amount: 0.5 },
  })
}
