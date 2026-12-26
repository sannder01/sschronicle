import { Builder, clamp, euler, random, TONE } from './builder.js'

/**
 * Diary. An open book, a spread for the day. The left side is as thick as the part of the year
 * that has gone, the right side as what is left; one light page is always half way over.
 * share: 0..1 of the year, written: is there anything on the page, turn: which way it leans.
 */
export default function book(count, { share = 0.5, written = false, turn = 0 } = {}) {
  const rand = random(47),
    build = new Builder(count),
    D = Math.max(14, Math.floor(Math.sqrt(count / 2.75))),
    W = Math.round(D * 0.7),
    thick = (part) => 1 + Math.round(clamp(part) * 7),
    sheets = { [-1]: thick(share), [1]: thick(1 - share) },
    leaf = 0.42,
    // a page leaves the spine steeply, then lies down
    rise = (u) => 3.4 * (1 - Math.exp(-u * 7)) * (1 - 0.42 * u) + 0.2
  for (const side of [-1, 1]) {
    const stack = sheets[side] * leaf
    for (let i = 0; i < W; i++) {
      const u = (i + 0.5) / W,
        y = rise(u) + stack,
        slope = Math.atan((rise(u + 0.02) - rise(u - 0.02)) / (0.04 * W))
      for (let j = 0; j < D; j++) {
        // lines of writing on the right page: short grey dashes, not anybody's words
        const line = j > 4 && j < D - 4 && j % 3 === 0 && i > 2 && i < W - 3,
          told =
            written &&
            side === 1 &&
            line &&
            (i * 7 + j * 13) % 11 > 1 &&
            i < W * (0.72 + (0.26 * ((j * 5) % 4)) / 3)
        build.add(side * (i + 0.7), y, j - D / 2, {
          s: [0.96, leaf * 0.9, 0.96],
          q: euler(0, 0, side * slope),
          tone: told ? -0.5 : 0,
          delay: clamp(u * 0.5 + rand() * 0.2),
          shade: 0.62 + 0.38 * Math.min(1, u * 5),
        })
      }
    }
    // the edges of the pages under the top one: in front and at the side
    for (let h = 1; h <= sheets[side]; h++) {
      const out = h % 2 ? 0 : 0.18
      for (let i = 0; i < W; i++)
        build.add(side * (i + 0.7), rise((i + 0.5) / W) + stack - h * leaf, D / 2 - 1 + out, {
          s: [0.96, leaf * 0.72, 0.96],
          tone: -0.05,
          shade: 0.82,
        })
      for (let j = 0; j < D - 1; j += 1)
        build.add(side * (W - 0.3 + out), rise(1) + stack - h * leaf, j - D / 2, {
          s: [0.96, leaf * 0.72, 0.96],
          tone: -0.05,
          shade: 0.82,
        })
    }
  }
  // the page in the air
  const lean = turn % 2 ? 1 : -1
  let x = 0,
    y = 3 + leaf * 4
  for (let i = 0; i < W; i++) {
    const u = i / W,
      angle = 1.42 - 1.05 * u * u
    x += Math.cos(angle)
    y += Math.sin(angle)
    for (let j = 0; j < D && build.left > D; j++)
      build.add(lean * x, y, j - D / 2, {
        s: [1.02, 0.16, 0.97],
        q: euler(0, 0, lean * angle),
        group: 2,
        delay: clamp(0.35 + u * 0.4 + rand() * 0.1),
      })
  }
  // a ribbon for today
  for (let j = 0; j < D + 5; j++) {
    const over = Math.max(0, j - D + 1)
    build.add(
      1.1,
      0.9 + sheets[1] * leaf - over * 0.95 + (over ? 0.3 : 0.5),
      j - D / 2 - Math.max(0, over - 0.6),
      {
        s: [1.5, over ? 1 : 0.3, over ? 0.3 : 1.02],
        tone: TONE.ACCENT,
        group: 1,
      },
    )
  }
  return build.finish({
    floor: -0.4,
    view: { yaw: -0.36, pitch: 0.62, fov: 18, pad: 1.03, sway: 0.8 },
    live: { kind: 'pages', amount: 0.05 },
  })
}
