import test from 'node:test'
import assert from 'node:assert/strict'
import { flat, isSingle, lens, lensShut, matrix3d, through } from '../components/room/diary/lens.js'

const PAGE = { w: 0.151, h: 0.204 }

const WINDOWS = [
  [1280, 720],
  [1440, 900],
  [1920, 945],
  [2560, 1440],
  [1024, 1366],
  [390, 844],
  [844, 390],
]

const QUADS = [
  {
    name: 'rectangle',
    w: 400,
    h: 540,
    corners: [
      [120, 80],
      [580, 80],
      [580, 700],
      [120, 700],
    ],
  },
  {
    name: 'trapezoid',
    w: 420,
    h: 560,
    corners: [
      [260, 90],
      [620, 90],
      [710, 630],
      [170, 630],
    ],
  },
  {
    name: 'tilted',
    w: 360,
    h: 480,
    corners: [
      [210, 140],
      [540, 95],
      [645, 575],
      [140, 520],
    ],
  },
]

const SAMPLES = [
  [0.5, 0.5],
  [0.25, 0.75],
  [0.8, 0.2],
  [0.15, 0.35],
  [0.7, 0.85],
]

function applyFlat([a, b, c, d, e, f, g, h], x, y) {
  const denom = g * x + h * y + 1
  return [(a * x + b * y + c) / denom, (d * x + e * y + f) / denom]
}

function applyCssMatrix3d(c, x, y) {
  const tx = c[0] * x + c[4] * y + c[12]
  const ty = c[1] * x + c[5] * y + c[13]
  const tz = c[2] * x + c[6] * y + c[14]
  const tw = c[3] * x + c[7] * y + c[15]
  return [tx / tw, ty / tw, tz / tw]
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function norm(v) {
  const len = Math.hypot(v[0], v[1], v[2])
  return [v[0] / len, v[1] / len, v[2] / len]
}

function project({ fov, tilt, far, lift }, w, h, point) {
  const s = Math.sin(tilt)
  const c = Math.cos(tilt)
  const back = [0, c, s]
  const up = [0, s, -c]
  const target = [up[0] * lift, up[1] * lift, up[2] * lift]
  const eye = [target[0] + back[0] * far, target[1] + back[1] * far, target[2] + back[2] * far]
  const zAxis = norm(sub(eye, target))
  const xAxis = norm(cross(up, zAxis))
  const yAxis = cross(zAxis, xAxis)
  const rel = sub(point, eye)
  const cx = dot(rel, xAxis)
  const cy = dot(rel, yAxis)
  const depth = -dot(rel, zAxis)
  assert.ok(depth > 0, `point behind camera: depth=${depth}`)
  const f = 1 / Math.tan((fov * Math.PI) / 360)
  const ndcX = (cx * f) / ((w / h) * depth)
  const ndcY = (cy * f) / depth
  return [((ndcX + 1) / 2) * w, ((1 - ndcY) / 2) * h]
}

function projectBox(shot, w, h, halfW, halfH) {
  return {
    tl: project(shot, w, h, [-halfW, 0, -halfH]),
    tr: project(shot, w, h, [halfW, 0, -halfH]),
    br: project(shot, w, h, [halfW, 0, halfH]),
    bl: project(shot, w, h, [-halfW, 0, halfH]),
    mid: project(shot, w, h, [0, 0, 0]),
  }
}

test('flat maps box corners onto the quad and through inverts any interior point', () => {
  for (const { name, w, h, corners } of QUADS) {
    const m = flat(w, h, corners)
    assert.equal(m.length, 8, `${name}: matrix length`)
    for (const v of m) assert.ok(Number.isFinite(v), `${name}: finite matrix`)

    const box = [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ]
    for (let i = 0; i < 4; i++) {
      const [px, py] = applyFlat(m, box[i][0], box[i][1])
      assert.ok(Math.abs(px - corners[i][0]) < 1e-6, `${name}: corner ${i} x`)
      assert.ok(Math.abs(py - corners[i][1]) < 1e-6, `${name}: corner ${i} y`)

      const [bx, by] = through(m, corners[i][0], corners[i][1])
      assert.ok(Math.abs(bx - box[i][0]) < 1e-6, `${name}: through corner ${i} x`)
      assert.ok(Math.abs(by - box[i][1]) < 1e-6, `${name}: through corner ${i} y`)
    }

    const xs = corners.map(([x]) => x)
    const ys = corners.map(([, y]) => y)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)

    for (const [u, v] of SAMPLES) {
      const x = u * w
      const y = v * h
      const [px, py] = applyFlat(m, x, y)
      assert.ok(px > minX && px < maxX, `${name}: sample (${u},${v}) x inside quad`)
      assert.ok(py > minY && py < maxY, `${name}: sample (${u},${v}) y inside quad`)

      const [bx, by] = through(m, px, py)
      assert.ok(Math.abs(bx - x) < 1e-6, `${name}: through (${u},${v}) x`)
      assert.ok(Math.abs(by - y) < 1e-6, `${name}: through (${u},${v}) y`)
    }
  }
})

test('matrix3d produces sixteen finite numbers that match flat as a CSS transform', () => {
  for (const { name, w, h, corners } of QUADS) {
    const m = flat(w, h, corners)
    const css = matrix3d(m)
    assert.equal(typeof css, 'string', `${name}: string output`)

    const match = /^matrix3d\(([^)]+)\)$/.exec(css)
    assert.ok(match, `${name}: matrix3d wrapper`)

    const raw = match[1].split(',')
    assert.equal(raw.length, 16, `${name}: 16 entries`)

    const c = raw.map((part, i) => {
      assert.ok(part.trim().length > 0, `${name}: non-empty entry ${i}`)
      const n = Number(part)
      assert.ok(Number.isFinite(n), `${name}: finite entry ${i}`)
      return n
    })
    assert.deepEqual(c.slice(8, 12), [0, 0, 1, 0], `${name}: z axis column`)

    const points = [[0, 0], [w, 0], [w, h], [0, h], ...SAMPLES.map(([u, v]) => [u * w, v * h])]
    for (const [x, y] of points) {
      const [fx, fy] = applyFlat(m, x, y)
      const [cx, cy, cz] = applyCssMatrix3d(c, x, y)
      assert.ok(Math.abs(cx - fx) < 1e-3, `${name}: (${x},${y}) x matches flat`)
      assert.ok(Math.abs(cy - fy) < 1e-3, `${name}: (${x},${y}) y matches flat`)
      assert.ok(Math.abs(cz) < 1e-9, `${name}: (${x},${y}) stays flat in z`)
    }
  }
})

test('lens frames the open spread inside the window with room for controls', () => {
  for (const [w, h] of WINDOWS) {
    const label = `${w}x${h}`
    const shot = lens(w, h, PAGE)
    assert.ok(Number.isFinite(shot.fov) && shot.fov > 0 && shot.fov < 180, `${label}: fov`)
    assert.ok(
      Number.isFinite(shot.tilt) && shot.tilt > 0 && shot.tilt < Math.PI / 2,
      `${label}: tilt`,
    )
    assert.ok(Number.isFinite(shot.far) && shot.far > 0, `${label}: far`)
    assert.ok(Number.isFinite(shot.lift), `${label}: lift`)

    const halfW = isSingle(w, h) ? PAGE.w / 2 : PAGE.w
    const { tl, tr, br, bl, mid } = projectBox(shot, w, h, halfW, PAGE.h / 2)

    for (const [x] of [tl, tr, br, bl]) {
      assert.ok(x >= 0 && x <= w, `${label}: inside window width`)
    }

    const topWidth = tr[0] - tl[0]
    const bottomWidth = br[0] - bl[0]
    assert.ok(topWidth > 0 && bottomWidth > topWidth, `${label}: perspective foreshortening`)
    assert.ok(bottomWidth > w * 0.5, `${label}: readable width`)

    assert.ok(Math.abs(mid[0] - w / 2) < 1e-6, `${label}: center x`)
    assert.ok(Math.abs((tl[0] + tr[0]) / 2 - w / 2) < 1e-6, `${label}: top center x`)
    assert.ok(Math.abs((bl[0] + br[0]) / 2 - w / 2) < 1e-6, `${label}: bottom center x`)
    assert.ok(Math.abs(tl[1] - tr[1]) < 1e-6, `${label}: level top edge`)
    assert.ok(Math.abs(bl[1] - br[1]) < 1e-6, `${label}: level bottom edge`)

    const topY = Math.min(tl[1], tr[1])
    const bottomY = Math.max(bl[1], br[1])
    assert.ok(topY >= 30, `${label}: top edge at or below 30px`)
    assert.ok(topY < h, `${label}: top edge inside window`)
    assert.ok(bottomY > topY, `${label}: positive height`)
    assert.ok(bottomY - topY > h * 0.5, `${label}: readable height`)

    if (h >= 560) {
      assert.ok(bottomY <= h - 60, `${label}: bottom edge at or above h - 60`)
    } else {
      assert.ok(bottomY > h, `${label}: low window prioritizes readable width`)
    }
  }

  const base = lens(1440, 900, PAGE)
  const scaled = lens(1440, 900, { w: PAGE.w * 2, h: PAGE.h * 2 })
  assert.ok(Math.abs(scaled.far - base.far * 2) < 1e-9, 'far scales with page size')
  assert.ok(Math.abs(scaled.lift - base.lift * 2) < 1e-9, 'lift scales with page size')
})

test('isSingle switches to one page on narrow, low, and nearly square windows', () => {
  assert.equal(isSingle(390, 844), true)
  assert.equal(isSingle(879, 600), true)
  assert.equal(isSingle(844, 390), true)
  assert.equal(isSingle(1280, 500), true)
  assert.equal(isSingle(1024, 1366), true)
  assert.equal(isSingle(1000, 1000), true)
  assert.equal(isSingle(1040, 1000), true)

  assert.equal(isSingle(1440, 900), false)
  assert.equal(isSingle(1280, 720), false)
  assert.equal(isSingle(1920, 945), false)
  assert.equal(isSingle(2560, 1440), false)
  assert.equal(isSingle(880, 560), false)
  assert.equal(isSingle(1100, 1000), false)
})

test('lensShut keeps the closed book inside the window across all sizes', () => {
  for (const [w, h] of WINDOWS) {
    const label = `${w}x${h}`
    const shot = lensShut(w, h, PAGE)
    assert.ok(Number.isFinite(shot.fov) && shot.fov > 0 && shot.fov < 180, `${label}: fov`)
    assert.ok(
      Number.isFinite(shot.tilt) && shot.tilt > 0 && shot.tilt < Math.PI / 2,
      `${label}: tilt`,
    )
    assert.ok(Number.isFinite(shot.far) && shot.far > 0, `${label}: far`)
    assert.equal(shot.lift, 0, `${label}: zero lift`)
    assert.ok(shot.tilt > lens(w, h, PAGE).tilt, `${label}: steeper angle than open book`)

    const { tl, tr, br, bl, mid } = projectBox(shot, w, h, PAGE.w / 2, PAGE.h / 2)
    for (const [x, y] of [tl, tr, br, bl]) {
      assert.ok(x >= 0 && x <= w, `${label}: inside window width`)
      assert.ok(y >= 0 && y <= h, `${label}: inside window height`)
    }

    assert.ok(Math.abs(mid[0] - w / 2) < 1e-6, `${label}: center x`)
    assert.ok(Math.abs(mid[1] - h / 2) < 1e-6, `${label}: center y`)
    assert.ok(Math.abs((tl[0] + tr[0]) / 2 - w / 2) < 1e-6, `${label}: top center x`)
    assert.ok(Math.abs((bl[0] + br[0]) / 2 - w / 2) < 1e-6, `${label}: bottom center x`)
    assert.ok(Math.abs(tl[1] - tr[1]) < 1e-6, `${label}: level top edge`)
    assert.ok(Math.abs(bl[1] - br[1]) < 1e-6, `${label}: level bottom edge`)

    const topWidth = tr[0] - tl[0]
    const bottomWidth = br[0] - bl[0]
    const height = Math.max(bl[1], br[1]) - Math.min(tl[1], tr[1])
    assert.ok(topWidth > 0 && bottomWidth > topWidth, `${label}: perspective foreshortening`)
    assert.ok(bottomWidth > w * 0.15, `${label}: visible width`)
    assert.ok(height > h * 0.2, `${label}: visible height`)
  }

  assert.ok(
    lensShut(390, 844, PAGE).far > lensShut(1440, 900, PAGE).far,
    'tall portrait window pulls the camera further back',
  )
  const tallShot = lensShut(320, 900, PAGE)
  const tall = projectBox(tallShot, 320, 900, PAGE.w / 2, PAGE.h / 2)
  for (const [x, y] of [tall.tl, tall.tr, tall.br, tall.bl]) {
    assert.ok(x >= 0 && x <= 320 && y >= 0 && y <= 900, '320x900: inside narrow portrait window')
  }
})
