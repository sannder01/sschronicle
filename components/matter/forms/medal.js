import { Builder, clamp, random, TONE } from './builder.js'

const LETTERS = {
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
}

/**
 * Progress. The medal of a rank puts itself together clockwise as experience grows; what is
 * not earned yet is an outline and points. letter: the rank, share: 0..1 of the way to the next one.
 */
export default function medal(count, { letter = 'E', share = 0.4 } = {}) {
  const rand = random(37),
    build = new Builder(count),
    R = Math.floor(Math.sqrt((count * 0.86) / Math.PI / 1.62)),
    glyph = [...String(letter).toUpperCase()].filter((char) => LETTERS[char]).slice(0, 3),
    scale = (R * 1.12) / Math.max(7, glyph.length * 6 - 1),
    wide = (glyph.length * 6 - 1) * scale,
    inLetter = (x, y) => {
      const col = Math.floor((x + wide / 2) / scale),
        row = Math.floor((3.5 * scale - y) / scale)
      if (row < 0 || row > 6 || col < 0) return false
      return LETTERS[glyph[Math.floor(col / 6)]]?.[row][col % 6] === '#'
    }
  const cells = []
  for (let x = -R; x <= R; x++)
    for (let y = -R; y <= R; y++) {
      const d = Math.hypot(x, y)
      if (d > R + 0.3) continue
      const angle = (Math.atan2(x, y) / (Math.PI * 2) + 1) % 1
      cells.push({ x, y, d, angle, mark: inLetter(x, y) })
    }
  const loose = []
  for (const cell of cells) {
    const { x, y, d, angle, mark } = cell,
      rim = d > R - 2.4,
      height = mark ? 2.2 : rim ? 1.7 : d > R - 3.8 ? 0.2 : 0.7
    if (!mark && angle > clamp(share, 0.02)) {
      // the outline of the whole medal is there from the start, its body comes with experience
      if (d > R - 1)
        build.add(x, y, 0.4, { s: 0.82, shade: 0.8, delay: clamp(angle * 0.8), group: 2 })
      else if ((x + y) % 2 === 0) loose.push(cell)
      continue
    }
    const from = clamp(angle * 0.8 + rand() * 0.15)
    build.add(x, y, height, {
      s: 0.97,
      tone: mark ? TONE.ACCENT : 0,
      shade: mark ? 1 : rim ? 0.98 : 0.86,
      delay: from,
      group: mark ? 1 : 0,
    })
    if (rim || mark)
      build.add(x, y, height - 1, { s: 0.97, tone: mark ? TONE.ACCENT : 0, shade: 0.7 })
    if (rim) build.add(x, y, height - 2, { s: 0.97, shade: 0.6 })
  }
  const drawn = build.size
  // what is not earned yet is only marked, a point for every second place
  for (const { x, y, angle } of loose) {
    if (build.left < 2) break
    build.add(x, y, 0.2, { s: 0.34, delay: clamp(angle * 0.7 + rand() * 0.3), shade: 0.95 })
  }
  return build.finish({
    fitTo: drawn,
    view: { yaw: -0.42, pitch: 0.12, fov: 20, pad: 1.16, at: [0, 0, 0] },
    live: { kind: 'drift', amount: 0.04 },
  })
}
