import { along, Builder, clamp, euler, random, TONE } from './builder.js'

const H = 15, // from the neck to the top of the sand room
  R = 8.4,
  NECK = 0.9,
  RIM = 9.2
// the inside of the glass at a height above (or below) the neck
const wall = (h) => NECK + (R - NECK) * Math.pow(Math.sin(clamp(h / H) * Math.PI * 0.5), 0.8)

const places = new Map()
/** Where sand can lie in one bulb, in the order it fills: from the neck up, or from the floor up. */
function room(size, up) {
  const key = `${size}:${up}`
  if (places.has(key)) return places.get(key)
  const list = [],
    rand = random(up ? 3 : 5)
  for (let h = size * 0.5; h < H; h += size)
    for (let x = -Math.ceil(R / size); x <= Math.ceil(R / size); x++)
      for (let z = -Math.ceil(R / size); z <= Math.ceil(R / size); z++) {
        const px = x * size,
          pz = z * size,
          r = Math.hypot(px, pz)
        if (r > wall(h) - size * 0.6) continue
        // above, the sand sinks in the middle; below, it heaps up there
        const order = up ? h + (R - r) * 0.42 : H - h + r * 0.62
        list.push({ x: px, y: up ? h + 0.6 : -h - 0.6, z: pz, order: order + rand() * 0.2 })
      }
  list.sort((a, b) => a.order - b.order)
  places.set(key, list)
  return list
}

/**
 * The focus timer. One cube is one second when they fit; a longer sitting lets a cube fall
 * every few seconds. total and left are in seconds.
 */
export default function hourglass(count, { total = 1500, left = 1500 } = {}) {
  const build = new Builder(count),
    frame = 250,
    sand = Math.max(60, Math.min(count - frame, total, 3400)),
    // the sand must fill about four fifths of a bulb
    size = Math.cbrt((Math.PI * R * R * H * 0.4) / sand),
    top = room(size, true),
    bottom = room(size, false),
    amount = Math.min(sand, top.length, bottom.length),
    above = Math.round(amount * clamp(left / total))
  for (let i = 0; i < amount; i++) {
    // cube number i is always the same cube: first above, then below. The last in is first out
    const upstairs = i < above,
      place = upstairs ? top[i] : bottom[amount - 1 - i]
    build.add(place.x, place.y, place.z, {
      s: size * 0.93,
      tone: TONE.ACCENT,
      group: 1,
    })
  }
  // a plate above, a plate below, and the ribs of the glass between them
  const plate = (y) => {
    const parts = 28
    for (let i = 0; i < parts; i++) {
      const a = (i / parts) * Math.PI * 2
      build.add(Math.cos(a) * RIM, y, Math.sin(a) * RIM, {
        s: [1.5, 0.9, 2.2],
        q: euler(0, -a, 0),
        tone: -0.06,
      })
    }
    for (let i = -6; i <= 6; i++) {
      const half = Math.sqrt(RIM * RIM - (i * 1.36) ** 2) - 0.7
      build.add(i * 1.36, y, 0, { s: [1.3, 0.62, half * 2], tone: 0 })
    }
  }
  plate(H + 1.5)
  plate(-H - 1.5)
  const ribs = 9,
    steps = 9
  for (let rib = 0; rib < ribs; rib++) {
    const a = (rib / ribs) * Math.PI * 2 + 0.2,
      at = (k) => {
        const h = (k / steps) * (H + 1),
          r = wall(Math.min(H, Math.abs(h))) + 0.55
        return [Math.cos(a) * r, h, Math.sin(a) * r]
      }
    for (let k = -steps; k < steps; k++) {
      const p = at(k),
        q = at(k + 1),
        d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]
      build.add((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, {
        s: [Math.hypot(...d) + 0.08, 0.17, 0.17],
        q: along(...d),
        tone: -0.35,
      })
    }
  }
  build.shade(size * 1.7, 0.42, 18)
  return build.finish({
    floor: -H - 2,
    view: { yaw: 0.45, pitch: 0.2, fov: 20, pad: 1.04 },
    live: { kind: 'none', amount: 0 },
  })
}
