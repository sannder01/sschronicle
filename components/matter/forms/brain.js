import { Builder, clamp, random } from './builder.js'
import { model } from './model.js'

// the parts of the model, two sides each, in the order agents take them
const PARTS = [[0, 1], [4, 5], [2, 3], [7], [6], [8]]
const AWAY = [
  [-1, 0.25, -1],
  [1, 0.25, -1],
  [-1, 0.8, 0.5],
  [1, 0.8, 0.5],
  [-1.1, -0.6, -0.2],
  [1.1, -0.6, -0.2],
  [0, 0.2, 1.4],
  [0, -1.2, 1.1],
  [0, -1.4, 0],
]
/** How many agents get a part of their own; the stem is always the shared memory. */
export const BRAIN_PARTS = PARTS.length - 1

/**
 * Brain. Every agent is a part of it: coloured when it works, plain when it rests.
 * agents: [{ on }], up to five. The group of a part is the number of its agent, from 1.
 */
export default function brain(count, { agents = [], open = 0 } = {}) {
  const rand = random(23),
    build = new Builder(count),
    cubes = model('brain', count),
    size = Math.cbrt(cubes.length) / 15,
    gap = (0.34 + open) * size,
    owner = new Map()
  PARTS.slice(0, BRAIN_PARTS).forEach((sides, at) => sides.forEach((side) => owner.set(side, at)))
  for (const { x, y, z, part, light } of cubes) {
    const at = owner.get(part),
      agent = agents[at],
      away = AWAY[part] || [0, 0, 0],
      deep = 0.4 + 0.6 * light
    build.add(x + away[0] * gap, y + away[1] * gap, z + away[2] * gap, {
      s: 1,
      // working parts differ a little, so two neighbours never melt into one
      tone: agent?.on ? 1 - (at % 3) * 0.17 : 0,
      group: agent ? at + 1 : 0,
      shade: deep,
      delay: clamp(0.15 * part * 0.5 + rand() * 0.4),
    })
  }
  return build.finish({
    view: { yaw: 2.25, pitch: 0.2, fov: 20, pad: 1.06 },
    pickMove: [0, 1.6 * size, 0],
    live: { kind: 'breathe', amount: 0.08 },
  })
}
