import { Builder, clamp, random, TONE } from './builder.js'

/** Profile. A calm slab: polished, almost still, one cube of it is yours. */
export default function slab(count) {
  const rand = random(19),
    build = new Builder(count),
    D = Math.floor(Math.sqrt((count * 0.8) / 1.9)),
    W = Math.floor(D * 1.62),
    H = Math.max(2, Math.round(D * 0.09)),
    mine = [Math.round(W * 0.76), Math.round(D * 0.66)]
  for (let x = 0; x < W; x++)
    for (let z = 0; z < D; z++) {
      const own = x === mine[0] && z === mine[1],
        edge = x === 0 || z === 0 || x === W - 1 || z === D - 1
      for (let y = 0; y < (edge ? H : 1); y++)
        build.add(x - (W - 1) / 2, H - y - 0.5 + (own ? 0.55 : 0), z - (D - 1) / 2, {
          s: 0.985,
          tone: own ? TONE.ACCENT : 0,
          shade: (y ? 0.75 : 0.93) + rand() * 0.05,
          delay: clamp((x + z) / (W + D) + rand() * 0.05),
        })
    }
  return build.finish({
    floor: 0,
    view: { yaw: 0.62, pitch: 0.5, fov: 16, pad: 1.05, sway: 0.4 },
    live: { kind: 'none', amount: 0 },
  })
}
