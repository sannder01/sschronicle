// Forms made from open 3D models: components/matter/forms/models.js keeps each as cubes on a
// grid in four sizes, and the largest that fits the number of cubes is unpacked here.
import { CAT, BRAIN } from './models.js'

const unpacked = new Map()
const MODELS = { cat: CAT, brain: BRAIN }

/** [{ x, y, z, part, light }], x and z around the middle, y from the ground, light 0..1. */
export function model(name, count) {
  const sizes = MODELS[name]
  for (let at = sizes.length - 1; at >= 0; at--) {
    const key = name + at
    if (!unpacked.has(key)) unpacked.set(key, unpack(...sizes[at]))
    const cubes = unpacked.get(key)
    if (cubes.length <= count || at === 0) return cubes
  }
}
function unpack([w, h, d], text) {
  const bytes = Uint8Array.from(atob(text), (char) => char.charCodeAt(0)),
    places = w * h * d,
    out = []
  let next = Math.ceil(places / 8)
  for (let at = 0; at < places; at++) {
    if (!((bytes[at >> 3] >> (at & 7)) & 1)) continue
    const value = bytes[next++]
    out.push({
      x: (at % w) - (w - 1) / 2,
      z: (Math.floor(at / w) % d) - (d - 1) / 2,
      y: Math.floor(at / (w * d)),
      part: value >> 4,
      light: (value & 15) / 15,
    })
  }
  return out
}
