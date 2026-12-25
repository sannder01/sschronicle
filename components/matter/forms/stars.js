import { Builder, clamp, euler, random, turn, TONE } from './builder.js'

// every place inside a small ball, from its middle outwards
const BALL = []
for (let x = -3; x <= 3; x++)
  for (let y = -3; y <= 3; y++)
    for (let z = -3; z <= 3; z++) {
      const d = Math.hypot(x, y, z)
      if (d <= 3.2) BALL.push([x, y, z, d])
    }
BALL.sort((a, b) => a[3] - b[3])
const RADIUS = { done: 2.3, now: 1.75, next: 1.45, wait: 1.05 }

/**
 * Learning. A constellation: topics are stars, links lead from what must be known to what
 * comes after. A mastered one shines, the ones being learned are coloured, the rest are pale.
 * stars: [{ id, x, y, state: done | now | next | wait }] in any units, links: [[from, to]].
 */
export default function stars(count, { stars: list = [], links = [] } = {}) {
  const rand = random(61),
    build = new Builder(count),
    sky = list.length
      ? list
      : Array.from({ length: 7 }, (_, i) => ({
          id: i + 1,
          x: i,
          y: Math.sin(i * 2.1),
          state: 'wait',
        })),
    xs = sky.map((s) => s.x),
    ys = sky.map((s) => s.y),
    [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)],
    // the sky keeps one size: more stars stand closer and are smaller
    unit = clamp(3.4 / Math.sqrt(sky.length), 0.42, 1),
    WIDE = 78,
    HIGH = 40,
    fit = (v, a, b, size) => (b - a < 0.001 ? 0 : ((v - a) / (b - a) - 0.5) * size),
    at = new Map()
  for (const star of sky)
    at.set(star.id, [
      fit(star.x, x0, x1, WIDE),
      -fit(star.y, y0, y1, HIGH),
      (rand() - 0.5) * 15,
      star.state,
    ])
  for (const star of sky) {
    const [x, y, z] = at.get(star.id),
      r = RADIUS[star.state] ?? 1,
      tone =
        star.state === 'done'
          ? TONE.LIT
          : star.state === 'now'
            ? TONE.ACCENT
            : star.state === 'next'
              ? 0.55
              : 0
    // every star is turned its own way; one that waits is a single cube
    const q = euler(rand() * 3, rand() * 3, rand() * 3),
      lone = r <= 1.1
    for (const [a, b, c, d] of BALL) {
      if (d > (lone ? 0 : r) || build.left < 40) break
      const [px, py, pz] = turn(q, a * unit * 1.02, b * unit * 1.02, c * unit * 1.02)
      build.add(x + px, y + py, z + pz, {
        s: lone ? unit * 1.7 : unit * 0.94,
        q,
        tone,
        group: star.id,
        shade: 0.9,
        delay: rand() * 0.6,
      })
    }
  }
  const room = Math.max(0, build.left - 60),
    step = clamp((links.length * 24) / Math.max(1, room * 0.6), 1.3, 6)
  for (const [from, to] of links) {
    const a = at.get(from),
      b = at.get(to)
    if (!a || !b) continue
    const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      rest = 3 * unit + 0.8,
      open = a[3] === 'done'
    for (let d = rest; d < long - rest; d += step) {
      if (build.left < 30) break
      const t = d / long
      build.add(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, {
        s: open ? 0.42 : 0.26,
        tone: open ? TONE.ACCENT : 0,
      })
    }
  }
  const drawn = build.size
  // far dust, so the sky has depth
  const dust = Math.min(build.left, Math.round(count * 0.09))
  for (let i = 0; i < dust; i++)
    build.add((rand() - 0.5) * WIDE * 1.7, (rand() - 0.5) * HIGH * 1.9, -12 - rand() * 60, {
      s: 0.16 + rand() * 0.3,
      tone: 0,
      shade: 0.8,
    })
  return build.finish({
    fitTo: drawn,
    view: { yaw: 0.16, pitch: 0.1, fov: 26, pad: 1.05 },
    pickMove: [0, 1.6, 3],
    live: { kind: 'drift', amount: 0.05 },
  })
}
