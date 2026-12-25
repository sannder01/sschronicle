import { Builder, clamp, euler, random, turn, TONE } from './builder.js'

// Bismuth grows in square terraces: the rim of every face runs ahead of its middle, and the
// steps wind down like a square stair. That is the crystal here, cube by cube.
const TERRACE = 2 // how wide a step is
function inside(block, x, y, z) {
  const dx = x - block.x,
    dy = y - block.y,
    dz = z - block.z,
    px = Math.abs(dx),
    py = Math.abs(dy),
    pz = Math.abs(dz),
    { a, b, c } = block
  if (px > a || py > b || pz > c) return false
  const sink = (rim, half, u, v) => {
    const wind = Math.atan2(v, u) / (2 * Math.PI) + 0.5
    return Math.min(Math.floor(rim / TERRACE + wind * 0.999), Math.floor(half * 0.55))
  }
  return (
    py <= b - sink(Math.min(a - px, c - pz), b, dx, dz) &&
    px <= a - sink(Math.min(b - py, c - pz), a, dz, dy) &&
    pz <= c - sink(Math.min(a - px, b - py), c, dx, dy)
  )
}

export const TILT = euler(0.42, 0.2, 0.3)
// the big cube, the ones that grew out of it, and how far along its growth each one starts
const HABIT = [
  { x: 0, y: 0, z: 0, a: 7, b: 7, c: 7 },
  { x: 6, y: 5.4, z: -5, a: 4.4, b: 5, c: 4.4 },
  { x: -6, y: -4, z: 5, a: 4, b: 4, c: 4 },
  { x: -5, y: 6, z: -2.6, a: 3, b: 4, c: 3 },
]

export function shell(blocks) {
  const cells = [],
    reach =
      Math.max(
        ...blocks.map((b) =>
          Math.max(Math.abs(b.x) + b.a, Math.abs(b.y) + b.b, Math.abs(b.z) + b.c),
        ),
      ) + 1,
    full = (x, y, z) => blocks.some((block) => inside(block, x, y, z))
  for (let y = -reach; y <= reach; y++)
    for (let x = -reach; x <= reach; x++)
      for (let z = -reach; z <= reach; z++) {
        if (!full(x, y, z)) continue
        if (
          full(x + 1, y, z) &&
          full(x - 1, y, z) &&
          full(x, y + 1, z) &&
          full(x, y - 1, z) &&
          full(x, y, z + 1) &&
          full(x, y, z - 1)
        )
          continue
        cells.push([x, y, z])
      }
  return cells
}
const scaled = (size) =>
  HABIT.map((block) =>
    Object.fromEntries(
      Object.entries(block).map(([k, v]) => [
        k,
        'abc'.includes(k) ? Math.max(1, Math.round(v * size)) : Math.round(v * size),
      ]),
    ),
  )

const cache = new Map()
/** The biggest crystal of at most `target` cubes. */
function grow(target) {
  if (cache.has(target)) return cache.get(target)
  let best = null
  for (let size = 0.4; size < 2; size += 0.07) {
    const blocks = scaled(size),
      cells = shell(blocks)
    if (best && cells.length > target) break
    best = { size, blocks, cells }
  }
  if (cache.size > 12) cache.clear()
  cache.set(target, best)
  return best
}

/**
 * Home. `records` is how many things the person has written down: the crystal grows with
 * them until it has as many cubes. `today` is what was done today: the small coloured
 * crystal on its shoulder. The rest of the matter lies around in a calm field.
 */
export default function crystal(count, { records = 900, today = 0 } = {}) {
  const rand = random(7),
    target = Math.round(clamp(records, Math.min(420, count * 0.42), count * 0.68)),
    { size, blocks, cells } = grow(target),
    build = new Builder(count),
    big = blocks[0].a,
    half = clamp(today <= 0 ? 1 : today < 5 ? 2 : today < 12 ? 3 : 4, 1, Math.max(2, big - 2)),
    bud = {
      x: big - Math.round(half * 0.1),
      y: Math.round(big * 0.62),
      z: Math.round(big * 0.55),
      a: half,
      b: half,
      c: half,
    },
    spots = cells.map((cell) => ({ cell, tone: 0, group: 1 }))
  for (const cell of shell([bud])) {
    if (!blocks.some((block) => inside(block, ...cell)))
      spots.push({ cell, tone: TONE.ACCENT, group: 2 })
  }
  let low = 0
  const placed = spots.map(({ cell, tone, group }) => {
    const at = turn(TILT, ...cell)
    low = Math.min(low, at[1])
    return { at, tone, group }
  })
  // it stands in the field up to its ankles
  const floor = low + 2.6 * size
  for (const { at, tone, group } of placed)
    build.add(at[0], at[1], at[2], { s: 0.955, q: TILT, tone, group })
  const fitTo = build.size
  // the field: a square net of small cubes that thins out to nothing, a little higher at the foot
  const rest = build.left,
    gap = 0.86 * Math.max(0.75, size),
    net = []
  const side = Math.ceil(Math.sqrt(rest / Math.PI)) + 3
  for (let i = -side; i <= side; i++)
    for (let j = -side; j <= side; j++) net.push([i * gap, j * gap, Math.hypot(i, j)])
  net.sort((a, b) => a[2] - b[2])
  const edge = Math.min(net[Math.min(net.length, rest) - 1]?.[2] || 1, (17 * size) / gap)
  for (const [x, z, r] of net.slice(0, rest)) {
    if (r > edge) break
    const far = r / edge,
      s = gap * 0.8 * Math.pow(clamp(1 - far * far), 0.7) + 0.02,
      rise = Math.exp(-(((r * gap) / (7 * size)) ** 2)) * 1.6 * size
    build.add(x, floor + rise + s / 2 - gap * 0.4 + rand() * 0.05, z, { s, tone: 0 })
  }
  build.shade(1.75, 0.66, 19)
  return build.finish({
    floor: floor - gap * 0.4,
    fitTo,
    view: { yaw: 0.66, pitch: 0.4, fov: 22, pad: 1.24 },
    live: { kind: 'breathe', amount: 0.07 },
  })
}
