// A form is a set of cubes. Each builder call adds one; the result is a few flat arrays the
// engine hands to the video card. No three.js here: the same arrays draw the still picture
// when there is no WebGL, and the tests run them in plain Node.

/** Small repeatable random numbers: a form looks the same every time it is built. */
export function random(seed = 1) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value))
export const lerp = (a, b, t) => a + (b - a) * t

/** Rotation by angles around x, then y, then z, as a quaternion. */
export function euler(x = 0, y = 0, z = 0) {
  const c1 = Math.cos(x / 2),
    c2 = Math.cos(y / 2),
    c3 = Math.cos(z / 2),
    s1 = Math.sin(x / 2),
    s2 = Math.sin(y / 2),
    s3 = Math.sin(z / 2)
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ]
}

/** Turns a point by a quaternion. */
export function turn([x, y, z, w], px, py, pz) {
  const tx = 2 * (y * pz - z * py),
    ty = 2 * (z * px - x * pz),
    tz = 2 * (x * py - y * px)
  return [
    px + w * tx + y * tz - z * ty,
    py + w * ty + z * tx - x * tz,
    pz + w * tz + x * ty - y * tx,
  ]
}

/** The rotation that lays the x axis along the direction from a to b. */
export function along(dx, dy, dz) {
  const length = Math.hypot(dx, dy, dz) || 1,
    x = dx / length,
    y = dy / length,
    z = dz / length
  if (x < -0.9999) return [0, 1, 0, 0]
  const w = 1 + x,
    size = Math.hypot(0, -z, y, w)
  return [0, -z / size, y / size, w / size]
}

/**
 * What a cube is made of. BASE is the plain material, INK its dark side, ACCENT the space's
 * colour, LIT the same colour shining. own(i) is one of eight extra colours (agents, folders).
 */
export const TONE = { BASE: 0, INK: -1, ACCENT: 1, LIT: 2 }
export const own = (index, lit = false) => 10 + (index % 8) + (lit ? 0.5 : 0)

export class Builder {
  constructor(count) {
    this.count = count
    this.size = 0
    this.pos = new Float32Array(count * 4) // x y z tone
    this.scl = new Float32Array(count * 4) // sx sy sz light (1 open, 0 buried)
    this.rot = new Float32Array(count * 4) // quaternion
    this.group = new Float32Array(count)
    this.delay = new Float32Array(count).fill(-1) // -1: any moment
  }
  get left() {
    return this.count - this.size
  }
  /** One cube. s is its side, or [sx, sy, sz] for a bar or a plate. Returns false when full. */
  add(x, y, z, { s = 0.94, tone = 0, q = null, group = 0, delay = -1, shade = 1 } = {}) {
    if (this.size >= this.count) return false
    const i = this.size++,
      k = i * 4
    this.pos[k] = x
    this.pos[k + 1] = y
    this.pos[k + 2] = z
    this.pos[k + 3] = tone
    if (Array.isArray(s)) this.scl.set(s, k)
    else this.scl.fill(s, k, k + 3)
    this.scl[k + 3] = shade
    if (q) this.rot.set(q, k)
    else this.rot[k + 3] = 1
    this.group[i] = group
    this.delay[i] = delay
    return true
  }
  /**
   * Buried cubes get less light: every cube looks at how many neighbours crowd it within
   * `reach`. It is what makes a pile of cubes read as one solid thing.
   */
  shade(reach = 1.6, strength = 0.75, crowd = 16) {
    const cells = new Map(),
      cell = (v) => Math.floor(v / reach),
      { pos, scl, size } = this
    for (let i = 0; i < size; i++) {
      const key = `${cell(pos[i * 4])},${cell(pos[i * 4 + 1])},${cell(pos[i * 4 + 2])}`
      const list = cells.get(key)
      if (list) list.push(i)
      else cells.set(key, [i])
    }
    for (let i = 0; i < size; i++) {
      const x = pos[i * 4],
        y = pos[i * 4 + 1],
        z = pos[i * 4 + 2],
        cx = cell(x),
        cy = cell(y),
        cz = cell(z)
      let near = 0
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const list = cells.get(`${cx + a},${cy + b},${cz + c}`)
            if (!list) continue
            for (const j of list) {
              if (j === i) continue
              const dx = pos[j * 4] - x,
                dy = pos[j * 4 + 1] - y,
                dz = pos[j * 4 + 2] - z,
                d = Math.sqrt(dx * dx + dy * dy + dz * dz)
              // what is above blocks more of the light than what is below
              if (d < reach) near += (1 - d / reach) * (1 + 0.9 * (dy / (d || 1)))
            }
          }
      scl[i * 4 + 3] *= 1 - strength * clamp(near / (crowd * 0.42))
    }
    return this
  }
  /** Cubes the form has no use for vanish next to the ones it has. */
  finish(view = {}) {
    const used = this.size,
      { pos, rot, scl } = this
    let k = 0
    while (this.size < this.count) {
      const i = this.size * 4,
        from = used ? ((k * 7919) % used) * 4 : 0
      pos[i] = used ? pos[from] : 0
      pos[i + 1] = used ? pos[from + 1] : 0
      pos[i + 2] = used ? pos[from + 2] : 0
      rot[i + 3] = 1
      scl[i + 3] = 1
      this.size++
      k++
    }
    return {
      count: this.count,
      used,
      pos,
      scl,
      rot,
      group: this.group,
      delay: this.delay,
      ...view,
    }
  }
}
