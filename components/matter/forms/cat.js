import { Builder, random } from './builder.js'
import { model } from './model.js'

/** Home, when nobody has touched anything for a while: the matter curls up and sleeps. */
export default function cat(count) {
  const rand = random(9),
    build = new Builder(count)
  for (const { x, y, z, part, light } of model('cat', count))
    build.add(x, y + 0.5, z, {
      s: 1,
      // the stripes of its coat, and the folds where the head and the tail rest on the body
      tone: light < 0.3 ? -0.42 : light < 0.48 ? -0.16 : 0,
      shade: 0.3 + 0.7 * (part / 15),
      delay: Math.min(1, y / 40 + rand() * 0.3),
    })
  return build.finish({
    floor: 0,
    view: { yaw: 2.1, pitch: 0.7, fov: 20, pad: 1.12, sway: 0.7 },
    live: { kind: 'breathe', amount: 0.16 },
  })
}
