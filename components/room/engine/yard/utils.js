// Procedural utilities, seeded noise, instancing kit, geometry builders,
// shader patching, resource tracking, and shared courtyard terrain height function.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const DEG = Math.PI / 180
export const BASE_Y = -7.0

// Exact golden-hour sun vector: elevation 11 deg, azimuth 17 deg left of -Z (backlit sunset)
export const GOLDEN_SUN_DIR = new THREE.Vector3(
  -Math.sin(17 * DEG) * Math.cos(11 * DEG),
  Math.sin(11 * DEG),
  -Math.cos(17 * DEG) * Math.cos(11 * DEG),
).normalize()

// Daytime sun: high (38 deg) and behind-right of the viewer (+X, +Z) so facades are brightly lit
export const DAY_SUN_DIR = new THREE.Vector3(
  Math.sin(42 * DEG) * Math.cos(38 * DEG),
  Math.sin(38 * DEG),
  Math.cos(42 * DEG) * Math.cos(38 * DEG),
).normalize()

// Night moonlight: high cold directional rim from front-right sky
export const NIGHT_MOON_DIR = new THREE.Vector3(
  Math.sin(34 * DEG) * Math.cos(42 * DEG),
  Math.sin(42 * DEG),
  -Math.cos(34 * DEG) * Math.cos(42 * DEG),
).normalize()

// Hero car placement (17.6m horizontal from window plane z=-4.25, slight angle on driveway)
export const HERO_CAR_POS = new THREE.Vector3(1.5, BASE_Y - 0.05, -21.8)
export const HERO_CAR_YAW = -1.02

/** Seeded LCG returning [0, 1). */
export function rng(seed = 1) {
  let s = seed >>> 0 || 1
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

/** Deterministic 2D value noise with smoothstep interpolation. */
export function noise2(seed = 1) {
  const r = rng(seed)
  const P = new Float32Array(65536)
  for (let i = 0; i < 65536; i++) P[i] = r()
  return (x, y) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const fx = x - xi
    const fy = y - yi
    const u = fx * fx * (3 - 2 * fx)
    const v = fy * fy * (3 - 2 * fy)
    const i0 = (xi & 255) << 8
    const i1 = ((xi + 1) & 255) << 8
    const j0 = yi & 255
    const j1 = (yi + 1) & 255
    const a = P[i0 | j0]
    const b = P[i1 | j0]
    const c = P[i0 | j1]
    const d = P[i1 | j1]
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
  }
}

export function fbm(n, x, y, oct = 5) {
  let s = 0,
    a = 0.5,
    norm = 0
  for (let i = 0; i < oct; i++) {
    s += n(x, y) * a
    norm += a
    a *= 0.5
    x = x * 2.05 + 11.7
    y = y * 2.05 + 5.3
  }
  return s / norm
}

export function ridged(n, x, y, oct = 5) {
  let s = 0,
    a = 0.5,
    w = 1,
    norm = 0
  for (let i = 0; i < oct; i++) {
    let v = 1 - Math.abs(n(x, y) * 2 - 1)
    v *= v
    s += v * a * w
    norm += a
    w = Math.min(1, v * 1.65)
    a *= 0.5
    x = x * 2.03 + 17.3
    y = y * 2.03 + 9.1
  }
  return s / norm
}

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** Per-yard shared shader uniforms. */
export function createUniforms(motion = true) {
  return {
    uTime: { value: 0 },
    uRealTime: { value: 0 },
    uWind: { value: motion ? 0.65 : 0 },
    uGale: { value: new THREE.Vector3(3.8, -1.9, 0.9) },
    uSunDir: { value: GOLDEN_SUN_DIR.clone() },
    uSunColor: { value: new THREE.Color('#ff8e36') },
    uDay: { value: 0 },
    uGolden: { value: 1 },
    uNight: { value: 0 },
    uWindowGlow: { value: 0.48 },
    uLampGlow: { value: 0.3 },
    uFogSunColor: { value: new THREE.Color('#f2a24c') },
    uFogSunPower: { value: 0.88 },
    uHeadPos0: { value: new THREE.Vector3() },
    uHeadDir0: { value: new THREE.Vector3(-0.85, -0.08, 0.52) },
    uHeadInt0: { value: 1.0 },
    uHeadPos1: { value: new THREE.Vector3() },
    uHeadDir1: { value: new THREE.Vector3(-0.85, -0.08, 0.52) },
    uHeadInt1: { value: 1.0 },
    uLampPos: {
      value: [
        new THREE.Vector3(-12.6, BASE_Y + 6.4, -17.3),
        new THREE.Vector3(14.6, BASE_Y + 6.4, -17.3),
        new THREE.Vector3(3.5, BASE_Y + 6.4, -27.5),
        new THREE.Vector3(-13.0, BASE_Y + 6.4, -27.5),
      ],
    },
    uLampInt: { value: 0.3 },
  }
}

/** Tracks GPU resources for deterministic disposal. */
export class Tracker {
  constructor() {
    this.geos = new Set()
    this.mats = new Set()
    this.texs = new Set()
    this.rts = new Set()
    this.meshes = new Set()
  }
  geo(g) {
    if (g) this.geos.add(g)
    return g
  }
  mat(m) {
    if (m) this.mats.add(m)
    return m
  }
  tex(t) {
    if (t) this.texs.add(t)
    return t
  }
  rt(r) {
    if (r) this.rts.add(r)
    return r
  }
  mesh(m) {
    if (m) this.meshes.add(m)
    return m
  }
  dispose() {
    for (const m of this.meshes) {
      if (typeof m.dispose === 'function') m.dispose()
    }
    for (const g of this.geos) g.dispose()
    for (const m of this.mats) m.dispose()
    for (const t of this.texs) t.dispose()
    for (const r of this.rts) r.dispose()
    this.meshes.clear()
    this.geos.clear()
    this.mats.clear()
    this.texs.clear()
    this.rts.clear()
  }
}

/** Procedural 2D canvas texture helper. */
export function canvasTex(
  w,
  h,
  draw,
  { srgb = true, repeat = null, aniso = 8, tracker = null } = {},
) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(repeat[0], repeat[1])
  }
  t.anisotropy = aniso
  if (tracker) tracker.tex(t)
  return t
}

// Pre-allocated helpers for building static transforms at init time
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _p = new THREE.Vector3()
const _e = new THREE.Euler()
const _up = new THREE.Vector3(0, 1, 0)

export function place(x, y, z, angle = 0, sx = 1, sy = 1, sz = 1) {
  _q.setFromAxisAngle(_up, angle)
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz))
}

export function placeEuler(x, y, z, rx, ry, rz, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz, 'YXZ')
  _q.setFromEuler(_e)
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz))
}

/** Builds a matrix orienting a unit cylinder/box (+Y axis) from point a to point b. */
const _ba = new THREE.Vector3()
const _bb = new THREE.Vector3()
const _bdir = new THREE.Vector3()
const _bq = new THREE.Quaternion()
export function strutMatrix(ax, ay, az, bx, by, bz, r0 = 1, r1 = 1) {
  _ba.set(ax, ay, az)
  _bb.set(bx, by, bz)
  const len = _ba.distanceTo(_bb)
  if (len < 1e-5) return new THREE.Matrix4().makeScale(0, 0, 0)
  _bdir.subVectors(_bb, _ba).divideScalar(len)
  _bq.setFromUnitVectors(_up, _bdir)
  _p.addVectors(_ba, _bb).multiplyScalar(0.5)
  return new THREE.Matrix4().compose(_p, _bq, _s.set(r0, len, r1))
}

/** Instancing kit collecting matrices and optional per-instance colors. */
export class Kit {
  constructor(tracker = null) {
    this.parts = new Map()
    this.tracker = tracker
  }
  def(name, geometry, material, opts = {}) {
    if (!this.parts.has(name)) {
      if (this.tracker) {
        this.tracker.geo(geometry)
        this.tracker.mat(material)
      }
      this.parts.set(name, { geometry, material, mats: [], colors: [], opts })
    }
    return this
  }
  add(name, matrix, color = null) {
    const p = this.parts.get(name)
    if (!p) throw new Error('Undefined Kit part: ' + name)
    p.mats.push(matrix)
    if (color) p.colors.push(color)
  }
  count(name) {
    const p = this.parts.get(name)
    return p ? p.mats.length : 0
  }
  totalCount() {
    let n = 0
    for (const p of this.parts.values()) n += p.mats.length
    return n
  }
  build(group) {
    const meshes = {}
    for (const [name, p] of this.parts) {
      if (!p.mats.length) continue
      const m = new THREE.InstancedMesh(p.geometry, p.material, p.mats.length)
      for (let i = 0; i < p.mats.length; i++) m.setMatrixAt(i, p.mats[i])
      if (p.colors.length === p.mats.length) {
        for (let i = 0; i < p.colors.length; i++) m.setColorAt(i, p.colors[i])
        if (m.instanceColor) m.instanceColor.needsUpdate = true
      }
      m.instanceMatrix.needsUpdate = true
      m.castShadow = p.opts.cast !== false
      m.receiveShadow = p.opts.receive !== false
      if (p.opts.depth) m.customDepthMaterial = p.opts.depth
      if (p.opts.frustumCulled === false) m.frustumCulled = false
      if (p.opts.renderOrder !== undefined) m.renderOrder = p.opts.renderOrder
      m.name = name
      m.computeBoundingSphere()
      if (this.tracker) this.tracker.mesh(m)
      group.add(m)
      meshes[name] = m
    }
    return meshes
  }
}

export function lathe(points, segs = 20) {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segs,
  )
}

/**
 * Safely merges heterogeneous BufferGeometries (handles mixed indexed/non-indexed
 * and optional vertex colors). Disposes source geometries by default.
 */
export function safeMerge(geos, disposeSources = true) {
  const valid = geos.filter(Boolean)
  if (!valid.length) return null
  let needColor = false
  for (const g of valid) {
    if (g.attributes.color) {
      needColor = true
      break
    }
  }
  const normalized = []
  for (const src of valid) {
    const g = src.index ? src.toNonIndexed() : src.clone()
    if (!g.attributes.normal) g.computeVertexNormals()
    const count = g.attributes.position.count
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
    }
    if (needColor && !g.attributes.color) {
      const col = new Float32Array(count * 3)
      col.fill(1)
      g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    }
    for (const key of Object.keys(g.attributes)) {
      if (
        key !== 'position' &&
        key !== 'normal' &&
        key !== 'uv' &&
        (key !== 'color' || !needColor)
      ) {
        g.deleteAttribute(key)
      }
    }
    normalized.push(g)
    if (disposeSources) src.dispose()
  }
  const merged = mergeGeometries(normalized, false)
  for (const g of normalized) g.dispose()
  return merged
}

/** Sets a uniform vertex color across all vertices of a geometry. */
export function tintGeo(geo, hexOrColor) {
  const c = hexOrColor instanceof THREE.Color ? hexOrColor : new THREE.Color(hexOrColor)
  const count = geo.attributes.position.count
  const arr = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    arr[i * 3] = c.r
    arr[i * 3 + 1] = c.g
    arr[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  return geo
}

/** Chains an onBeforeCompile shader patch cleanly without clobbering prior patches. */
export function patch(mat, key, fn) {
  const prev = mat.onBeforeCompile
  const prevKey = mat.userData.fxKey || ''
  mat.onBeforeCompile = (sh, r) => {
    if (prevKey && prev) prev.call(mat, sh, r)
    fn(sh)
  }
  mat.userData.fxKey = prevKey ? prevKey + '|' + key : key
  mat.customProgramCacheKey = () => mat.userData.fxKey
  return mat
}

/**
 * Wind sway vertex displacement for instanced whole trees (trunk + twigs + snow).
 * Uses local height above tree base (position.y) plus subtle twig flutter on outer canopy.
 */
export function windPatch(mat, U, amp = 0.045) {
  return patch(mat, 'wind' + amp.toFixed(3), (sh) => {
    sh.uniforms.uTime = U.uTime
    sh.uniforms.uWind = U.uWind
    sh.vertexShader =
      'uniform float uTime, uWind;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      #ifdef USE_INSTANCING
      {
        vec3 instPos = instanceMatrix[3].xyz;
        float ph = dot(instPos.xz, vec2(0.19, 0.23));
        float hLoc = max(transformed.y, 0.0);
        float bend = pow(hLoc * 0.13, 1.55) * ${amp.toFixed(4)} * uWind;
        float gust = sin(uTime * 1.45 + ph) + 0.42 * sin(uTime * 2.85 + ph * 1.7);
        float swayZ = cos(uTime * 1.15 + ph * 1.3) * 0.50;
        float tipFlut = sin(uTime * 4.4 + transformed.x * 3.1 + transformed.z * 2.7 + ph) * min(length(transformed.xz) * 0.012, 0.04) * uWind;
        transformed.x += (gust + tipFlut) * bend + tipFlut * 0.18;
        transformed.z += swayZ * bend + tipFlut * 0.12;
      }
      #endif`,
      )
  })
}

// ------------------------------------------------------------------ Shared Courtyard Terrain Height
const _tn1 = noise2(101)
const _tn2 = noise2(307)
const _tn3 = noise2(619)

/** Main courtyard driveway centerline Z as a function of X. */
export function drivewayZ(x) {
  return -21.6 + 1.5 * Math.sin(x * 0.032)
}

/** Distance from point (x,z) to a line segment (ax,az)-(bx,bz). */
function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax
  const dz = bz - az
  const l2 = dx * dx + dz * dz
  const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t))
}

// Footpath polyline segments across the yard
export const PATH_SEGS = [
  [1.8, -7.0, -3.5, -14.2],
  [-3.5, -14.2, -5.2, -21.8],
  [-5.2, -21.8, -2.2, -29.5],
  [-2.2, -29.5, 2.2, -48.0],
  [2.2, -48.0, 14.0, -49.5],
  [-2.2, -29.5, -12.5, -30.5],
  [8.0, -14.0, 20.0, -14.6],
  [-3.5, -14.2, -22.0, -14.8],
  [-3.5, -14.2, 8.0, -14.0],
]

// Parked car centers for snowdrift banking around them
export const PARKED_CARS = [
  { x: 9.2, z: -18.2, yaw: -1.52, color: 0x2a3846 },
  { x: 15.0, z: -18.0, yaw: -1.62, color: 0x52282a },
  { x: 21.5, z: -18.2, yaw: -1.54, color: 0x334038 },
  { x: 28.0, z: -18.6, yaw: -1.6, color: 0x4b4e54 },
  { x: -10.8, z: -18.8, yaw: 1.54, color: 0x242d38 },
  { x: -17.2, z: -19.2, yaw: 1.6, color: 0x625c52 },
  { x: -24.5, z: -19.5, yaw: 1.52, color: 0x2e3e4d },
  { x: 11.2, z: -24.4, yaw: 1.58, color: 0x472f34 },
  { x: 18.0, z: -24.2, yaw: 1.55, color: 0x2a333b },
  { x: -13.5, z: -25.0, yaw: -1.58, color: 0x454c46 },
  { x: -21.0, z: -25.4, yaw: -1.55, color: 0x2b3646 },
  { x: 6.5, z: -47.2, yaw: -1.56, color: 0x3b3d44 },
  { x: 16.5, z: -47.2, yaw: 1.58, color: 0x55483e },
  { x: -15.5, z: -47.5, yaw: 1.56, color: 0x2c3c44 },
]

// Reusable scratch surface record (zero allocations)
const _surf = { y: BASE_Y, road: 0, rut: 0, path: 0, drift: 0, ice: 0 }

/**
 * Evaluates courtyard height AND surface masks (mutates and returns shared scratch object).
 * Use yardHeight(x, z) for zero-allocation physics queries.
 */
export function evalYardSurface(x, z) {
  const rz = drivewayZ(x)
  const dzRoad = z - rz
  const dRoad = Math.abs(dzRoad)

  // Far access road in front of the 9-story & 12-story buildings
  const dFarRoad = Math.abs(z + 49.5)

  // Footpaths + circular path around playground (-7.5, -34.5)
  let dPath = 999
  for (let i = 0; i < PATH_SEGS.length; i++) {
    const s = PATH_SEGS[i]
    const d = segDist(x, z, s[0], s[1], s[2], s[3])
    if (d < dPath) dPath = d
  }
  const dPlayRing = Math.abs(Math.hypot(x + 7.5, z + 34.5) - 6.8)
  if (dPlayRing < dPath) dPath = dPlayRing

  const roadMask = (1 - smoothstep(2.55, 3.25, dRoad)) * (1 - smoothstep(42, 56, Math.abs(x)))
  const farRoadMask = (1 - smoothstep(2.05, 2.75, dFarRoad)) * (1 - smoothstep(46, 58, Math.abs(x)))
  const combinedRoad = Math.max(roadMask, farRoadMask)
  const pathMask = (1 - smoothstep(0.52, 1.18, dPath)) * (1 - combinedRoad * 0.88)

  // Two distinct compacted tire ruts inside the main cleared driveway (+ subtle wobble)
  const rutWobble = Math.sin(x * 0.14) * 0.08
  const rutA = Math.exp(-Math.pow((dzRoad - 0.86 - rutWobble) / 0.3, 2))
  const rutB = Math.exp(-Math.pow((dzRoad + 0.86 - rutWobble) / 0.3, 2))
  const rutMask = Math.min(1, (rutA + rutB) * roadMask)
  // Subtle packed snow ridge between the two tire ruts
  const midRidge = Math.exp(-Math.pow((dzRoad - rutWobble) / 0.42, 2)) * roadMask

  // Glossy ice patches scattered along ruts and compacted road surface
  const iceNoise = fbm(_tn3, x * 0.24 + 3.1, z * 0.24 - 1.9, 3)
  const icePatch = smoothstep(0.47, 0.68, iceNoise + rutMask * 0.22) * combinedRoad

  // Natural courtyard snow base undulation + soft drifts + gentle wind ripples
  const macro = (fbm(_tn1, x * 0.036 + 4.1, z * 0.036 - 2.7, 4) - 0.5) * 0.54
  const med = (fbm(_tn2, x * 0.16 - 3.2, z * 0.16 + 6.4, 3) - 0.5) * 0.18
  const clod = (ridged(_tn3, x * 0.42 + 1.3, z * 0.42 - 2.4, 3) - 0.45) * 0.042
  const ripple = Math.sin(x * 1.15 + _tn2(x * 0.3, z * 0.3) * 3.8) * 0.012

  // Footprints carved along footpaths (paired dimples)
  const foot =
    pathMask > 0.18
      ? (Math.sin(x * 4.4 + z * 4.2) * Math.cos(z * 4.8 - x * 2.4) * 0.038 - 0.015) * pathMask
      : 0

  // Plowed snowbanks along both edges of the main driveway: lumpy, irregular, burying most of the curb
  const bankShape =
    Math.exp(-Math.pow((dRoad - 3.85) / 1.35, 2)) * (1 - smoothstep(44, 58, Math.abs(x)))
  const bankLumps =
    0.55 +
    0.65 * fbm(_tn1, x * 0.22 + 2.0, z * 0.22, 3) +
    0.42 * ridged(_tn3, x * 0.55, z * 0.55, 3)
  const bankH = bankShape * 0.52 * bankLumps * (1 - pathMask * 0.9)

  // Smaller snowbank along far road
  const farBank =
    Math.exp(-Math.pow((dFarRoad - 3.35) / 1.15, 2)) *
    0.34 *
    (0.7 + 0.5 * _tn2(x * 0.28, z * 0.28)) *
    (1 - pathMask * 0.85)

  // Snowdrifts banked against apartment building walls & transformer booth
  let wallDrift = 0
  if (x > -6 && x < 36 && z > -55 && z < -48) {
    wallDrift +=
      Math.exp(-Math.pow((z + 51.5) / 2.2, 2)) * 0.52 * (0.6 + 0.5 * _tn2(x * 0.2, z * 0.2))
  }
  if (x > -65 && x < -24 && z > -59 && z < -51) {
    wallDrift += Math.exp(-Math.pow((z + 55.5) / 2.4, 2)) * 0.58
  }
  const dTrans = Math.hypot(x - 20.5, z + 36.0)
  if (dTrans < 6.5) {
    wallDrift += Math.exp(-Math.pow((dTrans - 3.0) / 1.6, 2)) * 0.42
  }
  if (z < -15 && z > -28) {
    for (let i = 0; i < 11; i++) {
      const pc = PARKED_CARS[i]
      const d = Math.hypot(x - pc.x, z - pc.z)
      if (d < 3.6) {
        wallDrift += Math.exp(-Math.pow((d - 1.8) / 1.0, 2)) * 0.25
      }
    }
  }

  // Playground flat-ish packed bowl
  const dPlay = Math.hypot(x + 7.5, z + 34.5)
  const playFlat = 1 - smoothstep(4.5, 7.5, dPlay)

  // Far industrial valley gently slopes down beyond the courtyard (z < -95)
  const farDrop = smoothstep(-90, -185, z) * -4.2

  // Assemble undisturbed snow height (with lumpy plowed edges and micro clods)
  let snowY =
    BASE_Y +
    0.23 +
    macro * (1 - playFlat * 0.7) +
    med * (1 - playFlat * 0.45) +
    clod * (0.35 + bankShape * 1.45) +
    ripple +
    bankH +
    farBank +
    wallDrift +
    farDrop

  // Carve footpaths & footprints into the snow
  snowY -= pathMask * 0.18
  snowY += foot

  // Carve compacted snow driveway + two deeper ruts + slight middle snow crown
  const roadY = BASE_Y - 0.05 + med * 0.18 - rutMask * 0.095 + midRidge * 0.055 + farDrop

  const y = snowY * (1 - combinedRoad) + roadY * combinedRoad

  _surf.y = y
  _surf.road = combinedRoad
  _surf.rut = rutMask
  _surf.path = pathMask
  _surf.drift = Math.min(1, (bankH + farBank + wallDrift) * 1.4)
  _surf.ice = icePatch
  return _surf
}

/** Zero-allocation ground height query at world (x, z). */
export function yardHeight(x, z) {
  return evalYardSurface(x, z).y
}
