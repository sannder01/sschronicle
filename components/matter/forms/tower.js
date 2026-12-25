import { Builder, clamp, random, TONE } from './builder.js'

const HIGH = 40
const around = (n) => {
  const ring = []
  for (let i = 0; i < n; i++) ring.push([i, 0])
  for (let i = 1; i < n; i++) ring.push([n - 1, i])
  for (let i = n - 2; i >= 0; i--) ring.push([i, n - 1])
  for (let i = n - 2; i > 0; i--) ring.push([0, i])
  return ring
}

/**
 * Challenges. A tower for each, a floor for each day. Kept days are solid, missed ones are
 * gaps held by the corners, the days to come are only marked by thin poles up to the roof.
 * towers: [{ id, days: 'dm.t…' }]: d done, m missed, t today, anything else is ahead.
 */
export default function tower(count, { towers = [] } = {}) {
  const rand = random(71),
    build = new Builder(count),
    list = towers.length ? towers.slice(0, 7) : [{ id: 0, days: '.'.repeat(30) }],
    floors = list.reduce((sum, item) => sum + Math.max(1, item.days.length), 0),
    budget = (count * 0.9) / floors,
    // as wide as the number of cubes allows
    n = budget >= 28 ? 8 : budget >= 20 ? 6 : budget >= 12 ? 4 : budget >= 8 ? 3 : 2,
    ring = around(n),
    longest = Math.max(...list.map((item) => item.days.length), 12),
    wide = 8,
    cell = wide / n,
    step = Math.min(cell, HIGH / longest),
    apart = wide * 1.75
  list.forEach((item, at) => {
    // the first one stands nearest, the others go back and to the side
    const x0 = (at - (list.length - 1) / 2) * apart,
      z0 = -Math.abs(at - (list.length - 1) / 2) * 5
    const total = item.days.length
    for (let i = 0; i < total; i++) {
      const kind = item.days[i],
        y = (i + 0.5) * step
      const put = (a, b, more) =>
        build.add(x0 + (a - (n - 1) / 2) * cell, y, z0 + (b - (n - 1) / 2) * cell, {
          s: [cell * 0.96, step * 0.9, cell * 0.96],
          group: item.id,
          delay: clamp((i / total) * 0.8 + rand() * 0.15),
          ...more,
        })
      if (kind === 'd' || kind === 't') {
        const lit = kind === 't'
        for (const [a, b] of ring) put(a, b, { tone: lit ? TONE.LIT : 0, shade: lit ? 1 : 0.92 })
      } else if (kind === 'm') {
        for (const [a, b] of [
          [0, 0],
          [n - 1, 0],
          [0, n - 1],
          [n - 1, n - 1],
        ])
          put(a, b, { tone: -0.35, shade: 0.8 })
      }
    }
    // what is left: four poles, a mark for every day, and the roof to reach
    const from = item.days.search(/[^dmt]/)
    if (from >= 0) {
      const top = total * step,
        half = wide / 2 - cell / 2
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        build.add(x0 + a * half, (from * step + top) / 2, z0 + b * half, {
          s: [0.3, top - from * step, 0.3],
          group: item.id,
        })
      for (let i = from; i < total; i++)
        build.add(x0 + half, (i + 0.5) * step, z0 + half, {
          s: [0.5, Math.min(0.5, step * 0.5), 0.5],
          group: item.id,
        })
      for (const [a, b] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ])
        build.add(x0 + a * half, top, z0 + b * half, {
          s: a ? [0.5, 0.5, wide - 0.4] : [wide - 0.4, 0.5, 0.5],
          tone: TONE.ACCENT,
          group: item.id,
        })
    }
    for (let a = -1; a <= 1; a += 2)
      build.add(x0, -0.3, z0 + a * wide * 0.32, {
        s: [wide * 1.3, 0.5, wide * 0.62],
        group: item.id,
      })
  })
  return build.finish({
    floor: -0.6,
    view: { yaw: 0.5, pitch: 0.2, fov: 22, pad: 1.05 },
    pickMove: [0, 1.4, 0],
    live: { kind: 'none', amount: 0 },
  })
}
