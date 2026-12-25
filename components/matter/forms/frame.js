import { Builder, clamp, TONE } from './builder.js'

/**
 * Notes. A thin frame around the sheet, and nothing else: the matter gets out of the way of
 * the words. ratio is the width of the sheet divided by its height.
 */
export default function frame(count, { ratio = 1.3 } = {}) {
  const build = new Builder(count),
    shape = clamp(ratio, 0.35, 4),
    deep = 2,
    // a string of beads all the way round, one wide and a few deep
    round = Math.floor((count * 0.96) / deep),
    H = Math.min(150, Math.max(20, Math.floor(round / 2 / (shape + 1)))),
    W = Math.floor(H * shape)
  const put = (x, y, at) => {
    for (let d = 0; d < deep; d++)
      build.add(x - (W - 1) / 2, y - (H - 1) / 2, -d, {
        s: 0.95,
        tone: at < 0.045 ? TONE.ACCENT : 0,
        delay: at,
        shade: 1 - d * 0.18,
      })
  }
  const all = 2 * (W + H) - 4
  let n = 0
  for (let x = 0; x < W; x++) put(x, H - 1, n++ / all)
  for (let y = H - 2; y >= 0; y--) put(W - 1, y, n++ / all)
  for (let x = W - 2; x >= 0; x--) put(x, 0, n++ / all)
  for (let y = 1; y < H - 1; y++) put(0, y, n++ / all)
  return build.finish({
    view: { yaw: 0, pitch: 0, fov: 10, pad: 1.004, sway: 0.12 },
    live: { kind: 'none', amount: 0 },
  })
}
