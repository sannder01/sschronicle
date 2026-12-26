// Small maths shared by the engine and the rooms.

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

export const ease = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) ** 3,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  soft: (t) => 0.5 - Math.cos(Math.PI * t) / 2,
  back: (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2,
}

/** The same pseudo-random numbers for the same seed: rooms look alike after a reload. */
export function random(seed = 1) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 4294967296
  }
}

/** A stable number from a string, for example to give a task its own tilt. */
export function hash(text) {
  let h = 2166136261
  for (const c of String(text)) h = Math.imul(h ^ c.codePointAt(0), 16777619)
  return h >>> 0
}

function adjugate(m) {
  return [
    m[4] * m[8] - m[5] * m[7],
    m[2] * m[7] - m[1] * m[8],
    m[1] * m[5] - m[2] * m[4],
    m[5] * m[6] - m[3] * m[8],
    m[0] * m[8] - m[2] * m[6],
    m[2] * m[3] - m[0] * m[5],
    m[3] * m[7] - m[4] * m[6],
    m[1] * m[6] - m[0] * m[7],
    m[0] * m[4] - m[1] * m[3],
  ]
}

function multiply(a, b) {
  const out = []
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      out.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[j + 3] + a[i * 3 + 2] * b[j + 6])
  return out
}

function basis([a, b, c, d]) {
  const m = [a[0], b[0], c[0], a[1], b[1], c[1], 1, 1, 1]
  const v = adjugate(m)
  const k = [0, 3, 6].map((i) => v[i] * d[0] + v[i + 1] * d[1] + v[i + 2])
  return m.map((value, i) => value * k[i % 3])
}

/** The view of a w x h box from the side, as a 3 x 3 matrix. Corners: top left, top right, bottom right, bottom left. */
export function perspective(w, h, quad) {
  const from = basis([
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ])
  const t = multiply(basis(quad), adjugate(from))
  const n = t[8] || 1
  return t.map((v) => v / n)
}

export function through(m, x, y) {
  const k = m[6] * x + m[7] * y + m[8]
  return [(m[0] * x + m[1] * y + m[2]) / k, (m[3] * x + m[4] * y + m[5]) / k]
}

/** The same as a CSS transform. */
export function boxToQuad(w, h, quad) {
  const m = perspective(w, h, quad)
  return `matrix3d(${m[0]},${m[3]},0,${m[6]},${m[1]},${m[4]},0,${m[7]},0,0,1,0,${m[2]},${m[5]},0,1)`
}

/** Even-odd test, polygon as [[x, y], ...]. */
export function inside(poly, x, y) {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

/** A flat sheet through points [x, y, d]: returns (x, y) => d. */
export function plane(points) {
  const n = points.length
  const mean = [0, 1, 2].map((i) => points.reduce((sum, p) => sum + p[i], 0) / n)
  let xx = 0
  let xy = 0
  let yy = 0
  let xd = 0
  let yd = 0
  for (const p of points) {
    const [x, y, d] = p.map((v, i) => v - mean[i])
    xx += x * x
    xy += x * y
    yy += y * y
    xd += x * d
    yd += y * d
  }
  const det = xx * yy - xy * xy
  if (Math.abs(det) < 1e-9) return () => mean[2]
  const a = (xd * yy - yd * xy) / det
  const b = (yd * xx - xd * xy) / det
  return (x, y) => mean[2] + a * (x - mean[0]) + b * (y - mean[1])
}
