import { Builder, TONE } from './builder.js'

// digits of a station board, 6 by 11 plates, strokes two plates thick
const GLYPHS = {
  0: [
    '.####.',
    '######',
    '##..##',
    '##..##',
    '##..##',
    '##..##',
    '##..##',
    '##..##',
    '##..##',
    '######',
    '.####.',
  ],
  1: [
    '..##..',
    '.###..',
    '####..',
    '####..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '######',
    '######',
  ],
  2: [
    '.####.',
    '######',
    '##..##',
    '....##',
    '....##',
    '...###',
    '..###.',
    '.###..',
    '###...',
    '######',
    '######',
  ],
  3: [
    '.####.',
    '######',
    '##..##',
    '....##',
    '..###.',
    '..####',
    '....##',
    '....##',
    '##..##',
    '######',
    '.####.',
  ],
  4: [
    '...###',
    '..####',
    '..####',
    '.##.##',
    '.##.##',
    '##..##',
    '##..##',
    '######',
    '######',
    '....##',
    '....##',
  ],
  5: [
    '######',
    '######',
    '##....',
    '##....',
    '#####.',
    '######',
    '....##',
    '....##',
    '##..##',
    '######',
    '.####.',
  ],
  6: [
    '.####.',
    '######',
    '##..##',
    '##....',
    '#####.',
    '######',
    '##..##',
    '##..##',
    '##..##',
    '######',
    '.####.',
  ],
  7: [
    '######',
    '######',
    '....##',
    '....##',
    '...##.',
    '...##.',
    '..##..',
    '..##..',
    '..##..',
    '.##...',
    '.##...',
  ],
  8: [
    '.####.',
    '######',
    '##..##',
    '##..##',
    '.####.',
    '######',
    '##..##',
    '##..##',
    '##..##',
    '######',
    '.####.',
  ],
  9: [
    '.####.',
    '######',
    '##..##',
    '##..##',
    '##..##',
    '######',
    '.#####',
    '....##',
    '##..##',
    '######',
    '.####.',
  ],
  ':': ['..', '..', '..', '##', '##', '..', '..', '##', '##', '..', '..'],
  '-': [
    '......',
    '......',
    '......',
    '......',
    '######',
    '######',
    '......',
    '......',
    '......',
    '......',
    '......',
  ],
}
const HIGH = 11
const widthOf = (text) => [...text].reduce((sum, c) => sum + (GLYPHS[c]?.[0].length ?? 3) + 1, -1)

/**
 * Schedule. A station board of flat plates: when the thing starts, and in the accent colour how
 * long until then. A plate that changes flips over, column after column.
 * rows: [{ text: '10:45', hot, right }]: texts of digits only. narrow: one row over the other.
 */
export default function flipboard(count, { rows = [], narrow = false } = {}) {
  const [first = { text: '--:--' }, second] = rows,
    build = new Builder(count),
    lines = narrow && second ? [[first], [second]] : [[first, second].filter(Boolean)],
    NX = narrow ? 32 : 67,
    NY = lines.length * (HIGH + 2),
    k = Math.max(1, Math.floor(Math.sqrt((count - 20) / (NX * NY)))),
    lit = new Map()
  const print = ({ text, hot }, x0, y0) => {
    let x = x0
    for (const letter of text) {
      const glyph = GLYPHS[letter]
      if (glyph)
        glyph.forEach((line, r) =>
          [...line].forEach((mark, c) => {
            if (mark === '#') lit.set(`${x + c},${y0 + r}`, hot ? 2 : 1)
          }),
        )
      x += (glyph?.[0].length ?? 3) + 1
    }
  }
  lines.forEach((items, n) =>
    items.forEach((item, at) => {
      const right = at === 1 || (narrow && n === 1)
      print(item, right ? NX - 1 - widthOf(item.text) : 1, n * (HIGH + 2) + 1)
    }),
  )
  // dark sheets behind the plates, so the page does not shine through between them
  const parts = narrow ? 4 : 10
  for (let i = 0; i < parts; i++)
    for (let j = 0; j < 2; j++)
      build.add(((i + 0.5) / parts - 0.5) * NX * 1.02, (j - 0.5) * 0.46 * NY, -0.3, {
        s: [(NX * 1.36) / parts, NY * 0.59, 0.3],
        tone: TONE.INK,
        shade: 0.7,
      })
  for (let x = 0; x < NX; x++)
    for (let y = 0; y < NY; y++) {
      const on = lit.get(`${x},${y}`)
      for (let a = 0; a < k; a++)
        for (let b = 0; b < k; b++)
          build.add(
            (x + (a + 0.5) / k - NX / 2) * 1.06,
            (NY / 2 - y - (b + 0.5) / k) * 1.06,
            on ? 0.42 : 0,
            {
              s: [0.98 / k, 0.98 / k, on ? 0.7 : 0.4],
              // the other side of a plate is the lit one
              q: on ? [1, 0, 0, 0] : null,
              tone: on === 2 ? TONE.ACCENT : on ? 0 : TONE.INK,
              delay: (x / NX) * 0.8 + (y / NY) * 0.12,
              shade: on ? 1 : 0.86,
            },
          )
    }
  return build.finish({
    keep: true,
    view: { yaw: 0.1, pitch: 0.06, fov: 12, pad: 1.01, sway: 0.7 },
    live: { kind: 'none', amount: 0 },
  })
}
