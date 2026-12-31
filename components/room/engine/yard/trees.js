// Realistic winter courtyard trees: 4 unique buffered deciduous prototypes
// (2 weeping birches, 1 round-crowned elm, 1 round-crowned maple) built with
// curved 5-8 segment limbs, golden-angle alternating branching, 6-7 recursion levels,
// 4500-5500 fine 2-5mm 3-sided twigs per hero tree, crotch snow clumps, shader-driven
// top-only patchy snow & leeward trunk snow, plus 2 ragged drooping spruce prototypes
// with thick snow pillows and dark gaps between whorls. All placed via InstancedMesh.
import * as THREE from 'three'
import {
  HERO_CAR_POS,
  Kit,
  PARKED_CARS,
  drivewayZ,
  placeEuler,
  rng,
  windPatch,
  yardHeight,
} from './utils.js'

const GOLDEN_ANGLE = 2.399963229728653 // ~137.508 deg
const _up = new THREE.Vector3(0, 1, 0)
const _rightFallback = new THREE.Vector3(1, 0, 0)

/**
 * Fast indexed tube/cone geometry accumulator using parallel-transport frames
 * so curved branches never twist and thousands of fine twigs assemble in milliseconds.
 */
class BranchBuffer {
  constructor() {
    this.pos = []
    this.norm = []
    this.uv = []
    this.idx = []
  }

  /**
   * Appends a smoothly curved tapered tube along `pts` with per-ring `radii`.
   * If `closedTip` is true and the final radius is tiny, collapses the last ring
   * into a single sharp apex vertex (only `sides` triangles for the tip segment!).
   */
  addTube(pts, radii, sides, uvScale = 1.0, closedTip = false) {
    const n = pts.length
    if (n < 2) return
    const pos = this.pos
    const norm = this.norm
    const uv = this.uv
    const idx = this.idx

    // Initial tangent & perpendicular frame (uAxis, vAxis)
    let tx = pts[1][0] - pts[0][0]
    let ty = pts[1][1] - pts[0][1]
    let tz = pts[1][2] - pts[0][2]
    let tl = Math.hypot(tx, ty, tz) || 1
    tx /= tl
    ty /= tl
    tz /= tl

    // Pick reference vector least aligned with tangent
    let rx = Math.abs(ty) < 0.9 ? 0 : 1
    let ry = Math.abs(ty) < 0.9 ? 1 : 0
    let rz = 0
    // uAxis = normalize(ref x tangent)
    let ux = ry * tz - rz * ty
    let uy = rz * tx - rx * tz
    let uz = rx * ty - ry * tx
    let ul = Math.hypot(ux, uy, uz) || 1
    ux /= ul
    uy /= ul
    uz /= ul
    // vAxis = tangent x uAxis
    let vx = ty * uz - tz * uy
    let vy = tz * ux - tx * uz
    let vz = tx * uy - ty * ux

    const ringVerts = sides + 1 // +1 for clean U seam on textured bark
    const baseVert = pos.length / 3
    const ringCount = closedTip ? n - 1 : n
    let accLen = 0

    for (let i = 0; i < ringCount; i++) {
      const p = pts[i]
      if (i > 0) {
        const dx = p[0] - pts[i - 1][0]
        const dy = p[1] - pts[i - 1][1]
        const dz = p[2] - pts[i - 1][2]
        accLen += Math.hypot(dx, dy, dz)

        // Compute new tangent and parallel-transport (u, v) cleanly without twist
        const nxt = i < n - 1 ? pts[i + 1] : p
        let ntx = nxt[0] - pts[i - 1][0]
        let nty = nxt[1] - pts[i - 1][1]
        let ntz = nxt[2] - pts[i - 1][2]
        const ntl = Math.hypot(ntx, nty, ntz) || 1
        ntx /= ntl
        nty /= ntl
        ntz /= ntl

        // Re-orthogonalize u against new tangent
        const dotUT = ux * ntx + uy * nty + uz * ntz
        ux -= ntx * dotUT
        uy -= nty * dotUT
        uz -= ntz * dotUT
        ul = Math.hypot(ux, uy, uz)
        if (ul < 1e-4) {
          ux = -ntz
          uy = 0
          uz = ntx
          ul = Math.hypot(ux, uy, uz) || 1
        }
        ux /= ul
        uy /= ul
        uz /= ul
        vx = nty * uz - ntz * uy
        vy = ntz * ux - ntx * uz
        vz = ntx * uy - nty * ux
        tx = ntx
        ty = nty
        tz = ntz
      }

      const rad = radii[i]
      const vCoord = accLen * uvScale
      for (let s = 0; s <= sides; s++) {
        const ang = (s / sides) * Math.PI * 2
        const ca = Math.cos(ang)
        const sa = Math.sin(ang)
        const nx = ux * ca + vx * sa
        const ny = uy * ca + vy * sa
        const nz = uz * ca + vz * sa
        pos.push(p[0] + nx * rad, p[1] + ny * rad, p[2] + nz * rad)
        norm.push(nx, ny, nz)
        uv.push(s / sides, vCoord)
      }
    }

    // Side quads between rings (CCW outward winding verified: (b-a)x(c-a) points outward)
    for (let i = 0; i < ringCount - 1; i++) {
      const r0 = baseVert + i * ringVerts
      const r1 = baseVert + (i + 1) * ringVerts
      for (let s = 0; s < sides; s++) {
        const a = r0 + s
        const b = r0 + s + 1
        const c = r1 + s
        const d = r1 + s + 1
        idx.push(a, b, c, b, d, c)
      }
    }

    // Optional tapered apex tip (3 triangles for a 3-sided twig, outward CCW winding)
    if (closedTip) {
      const tip = pts[n - 1]
      const prev = pts[n - 2]
      let ntx = tip[0] - prev[0]
      let nty = tip[1] - prev[1]
      let ntz = tip[2] - prev[2]
      const ntl = Math.hypot(ntx, nty, ntz) || 1
      const apexIdx = pos.length / 3
      pos.push(tip[0], tip[1], tip[2])
      norm.push(ntx / ntl, nty / ntl, ntz / ntl)
      uv.push(0.5, (accLen + ntl) * uvScale)

      const lastRing = baseVert + (ringCount - 1) * ringVerts
      for (let s = 0; s < sides; s++) {
        idx.push(lastRing + s, lastRing + s + 1, apexIdx)
      }
    }
  }

  /** Appends an ultra-lightweight 3-sided tapered twig pyramid (just 3 triangles!). */
  addMiniTwig(ax, ay, az, bx, by, bz, r0) {
    const pos = this.pos
    const norm = this.norm
    const uv = this.uv
    const idx = this.idx

    let tx = bx - ax,
      ty = by - ay,
      tz = bz - az
    const len = Math.hypot(tx, ty, tz)
    if (len < 1e-4) return
    tx /= len
    ty /= len
    tz /= len

    let rx = Math.abs(ty) < 0.9 ? 0 : 1
    let ry = Math.abs(ty) < 0.9 ? 1 : 0
    let ux = ry * tz
    let uy = -rx * tz
    let uz = rx * ty - ry * tx
    const ul = Math.hypot(ux, uy, uz) || 1
    ux /= ul
    uy /= ul
    uz /= ul
    const vx = ty * uz - tz * uy
    const vy = tz * ux - tx * uz
    const vz = tx * uy - ty * ux

    const base = pos.length / 3
    // 3 base vertices around circle + 1 tip apex = 4 vertices, 3 triangles!
    const angles = [0, 2.0943951, 4.1887902]
    for (let s = 0; s < 3; s++) {
      const ca = Math.cos(angles[s])
      const sa = Math.sin(angles[s])
      const nx = ux * ca + vx * sa
      const ny = uy * ca + vy * sa
      const nz = uz * ca + vz * sa
      pos.push(ax + nx * r0, ay + ny * r0, az + nz * r0)
      norm.push(nx, ny, nz)
      uv.push(s / 3, 0)
    }
    pos.push(bx, by, bz)
    norm.push(tx, ty, tz)
    uv.push(0.5, len)

    const apex = base + 3
    idx.push(base, base + 1, apex)
    idx.push(base + 1, base + 2, apex)
    idx.push(base + 2, base, apex)
  }

  /** Appends a small organic snow clump tucked into a branch crotch / fork. */
  addSnowClump(cx, cy, cz, rx, ry, rz, rand) {
    const pos = this.pos
    const norm = this.norm
    const uv = this.uv
    const idx = this.idx

    const base = pos.length / 3
    // Compact lumpy octahedral pillow (8 vertices, 12 triangles)
    const dirs = [
      [0, 1, 0],
      [1, 0.15, 0],
      [0.5, 0.12, 0.866],
      [-0.5, 0.12, 0.866],
      [-1, 0.15, 0],
      [-0.5, 0.12, -0.866],
      [0.5, 0.12, -0.866],
      [0, -0.35, 0],
    ]
    for (let i = 0; i < dirs.length; i++) {
      const d = dirs[i]
      const wob = 0.82 + rand() * 0.36
      const px = d[0] * rx * wob
      const py = d[1] * ry * wob
      const pz = d[2] * rz * wob
      const nl = Math.hypot(d[0], d[1], d[2]) || 1
      pos.push(cx + px, cy + py, cz + pz)
      norm.push(d[0] / nl, d[1] / nl, d[2] / nl)
      uv.push(0.5 + d[0] * 0.5, 0.5 + d[2] * 0.5)
    }
    for (let s = 0; s < 6; s++) {
      const a = base + 1 + s
      const b = base + 1 + ((s + 1) % 6)
      idx.push(base, b, a)
      idx.push(base + 7, a, b)
    }
  }

  toGeometry() {
    if (!this.pos.length) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    if (this.pos.length / 3 > 65535) {
      g.setIndex(new THREE.Uint32BufferAttribute(this.idx, 1))
    } else {
      g.setIndex(this.idx)
    }
    g.computeBoundingSphere()
    return g
  }
}

/**
 * Generates a single organic deciduous winter tree prototype with:
 * - 5-8 curved segments on main/secondary branches (noise + upward phototropism on young shoots + gravity droop on long limbs)
 * - Smoothly tapering radius, child base radius 0.55-0.70 of parent at attachment
 * - 25-50 deg branching angles, alternating sides, golden angle around parent axis
 * - Up to 7 levels (0..6) on hero trees producing ~4500-5600 fine 2-5mm twigs!
 * - Birch: white papery trunk + dark brown-grey weeping twigs drooping at tips
 * - Elm / Maple: full spherical/oval crown (not a flat fan of sticks!)
 * - Soft 3D snow clumps tucked into major branch forks
 */
function buildDeciduousPrototype({
  species = 'elm',
  seed = 100,
  detail = 'hero', // 'hero' (7 levels, ~5k twigs) | 'mid' (5 levels) | 'low' (4 levels)
}) {
  const r = rng(seed)
  const isBirch = species === 'birch'
  const isMaple = species === 'maple'
  const isElm = species === 'elm'

  const trunkBuf = new BranchBuffer() // Birch white trunk (or unused for elm/maple)
  const majorBuf = new BranchBuffer() // Shadow-casting skeleton (levels 0..3)
  const twigsBuf = new BranchBuffer() // Fine canopy filigree (levels 4..6, castShadow=false)
  const crotchSnow = new BranchBuffer() // Organic 3D snow clumps nestled in forks
  const shedAnchors = []

  const maxLevel = detail === 'hero' ? 6 : 3
  const height = isBirch ? 9.4 + r() * 1.4 : isMaple ? 7.9 + r() * 1.0 : 8.4 + r() * 1.2
  const baseRadius = isBirch
    ? 0.145 + r() * 0.025
    : isMaple
      ? 0.195 + r() * 0.03
      : 0.225 + r() * 0.035

  // Spherical/oval crown envelope for elms and maples so the silhouette reads as a full round crown
  const crownCenterY = height * (isBirch ? 0.64 : 0.62)
  const crownRadXZ = height * (isBirch ? 0.27 : isMaple ? 0.44 : 0.47)
  const crownRadY = height * (isBirch ? 0.4 : 0.38)

  const tmpDir = new THREE.Vector3()
  const tmpSide = new THREE.Vector3()
  const tmpBin = new THREE.Vector3()
  const tmpChild = new THREE.Vector3()

  let twigCount = 0

  function growBranch(origin, dir, len, rad0, level, azimSeed) {
    twigCount++

    // Choose segment count & radial facets per level (lean budgets for far & low trees)
    let segs
    let sides
    if (level === 0) {
      segs = detail === 'hero' ? 8 : detail === 'mid' ? 6 : 5
      sides = detail === 'hero' ? 7 : detail === 'mid' ? 6 : 5
    } else if (level === 1) {
      segs = detail === 'hero' ? 6 : detail === 'mid' ? 5 : 4
      sides = detail === 'hero' ? 5 : detail === 'mid' ? 5 : 4
    } else if (level === 2) {
      segs = detail === 'hero' ? 5 : detail === 'mid' ? 4 : 3
      sides = detail === 'hero' ? 4 : detail === 'mid' ? 4 : 3
    } else if (level === 3) {
      segs = detail === 'hero' ? 4 : 2
      sides = 3
    } else if (level === 4) {
      segs = 2
      sides = 3
    } else {
      segs = 1
      sides = 3
    }

    // Ultra-fine terminal twigs (level 6 on hero; level 3 on low): fast 3-tri tapered shoots
    if (
      level === maxLevel &&
      ((detail === 'hero' && level >= 6) || (detail === 'low' && level >= 3))
    ) {
      const rTip =
        detail === 'hero'
          ? Math.min(Math.max(rad0, 0.0018), 0.0045)
          : Math.min(Math.max(rad0, 0.008), 0.018)
      // Birch terminal twigs droop gracefully downward; elm/maple curve gently upward
      const droop = isBirch ? -0.44 - r() * 0.36 : 0.16 + r() * 0.18
      let dx = dir.x + (r() - 0.5) * 0.36
      let dy = dir.y + droop
      let dz = dir.z + (r() - 0.5) * 0.36
      const dl = Math.hypot(dx, dy, dz) || 1
      dx /= dl
      dy /= dl
      dz /= dl
      ;(detail === 'low' ? majorBuf : twigsBuf).addMiniTwig(
        origin[0],
        origin[1],
        origin[2],
        origin[0] + dx * len,
        origin[1] + dy * len,
        origin[2] + dz * len,
        rTip,
      )
      return
    }

    // Build curved centerline with smooth organic noise + phototropism / gravity droop
    const pts = [[origin[0], origin[1], origin[2]]]
    const radii = [rad0]
    const segDirs = []

    let cx = origin[0],
      cy = origin[1],
      cz = origin[2]
    let dx = dir.x,
      dy = dir.y,
      dz = dir.z
    const stepLen = len / segs

    // Curvature personality per species and level
    const droopRate = isBirch
      ? level >= 4
        ? -0.34
        : level >= 2
          ? -0.14
          : -0.02
      : level === 1
        ? -0.06
        : level === 2
          ? -0.04
          : 0.07
    const upLift = !isBirch && level >= 3 ? 0.12 : level === 0 ? 0.06 : 0.0
    const noiseAmp = level === 0 ? 0.07 : level <= 2 ? 0.16 : 0.24
    const phX = r() * 10,
      phY = r() * 10,
      phZ = r() * 10

    // Radius tapers smoothly to near-zero on terminal level, or to 0.32..0.48 on parent limbs
    const endFrac = level === maxLevel ? 0.08 : level === 0 ? 0.18 : 0.36

    for (let s = 1; s <= segs; s++) {
      const f = s / segs
      // Smooth wave noise along limb (never jagged sharp kinks)
      const nx = Math.sin(f * 3.8 + phX) * noiseAmp
      const ny = Math.sin(f * 3.1 + phY) * (noiseAmp * 0.65)
      const nz = Math.cos(f * 3.6 + phZ) * noiseAmp

      // Gravity droop increases along length (heavier toward tip); young elm/maple shoots pull softly up
      let curveY = droopRate * (0.4 + f * 1.1) + upLift * (1.0 - f * 0.4)

      // Gentle crown-sphere guidance for elm & maple so branches fill a round ball silhouette
      if (!isBirch && level >= 1 && level <= 3) {
        const rx = cx / crownRadXZ
        const ry = (cy - crownCenterY) / crownRadY
        const rz = cz / crownRadXZ
        const dSphere = rx * rx + ry * ry + rz * rz
        if (dSphere > 0.85) {
          // Gently steer tips along the crown shell instead of poking out like straight spokes
          dx -= rx * 0.16
          dy -= ry * 0.14
          dz -= rz * 0.16
        }
      }

      dx += nx
      dy += ny + curveY
      dz += nz
      const dl = Math.hypot(dx, dy, dz) || 1
      dx /= dl
      dy /= dl
      dz /= dl

      cx += dx * stepLen
      cy += dy * stepLen
      cz += dz * stepLen

      pts.push([cx, cy, cz])
      segDirs.push([dx, dy, dz])

      // Smooth nonlinear taper (slightly flared base on trunk)
      const taper = Math.pow(1 - f, 0.85) * (1 - endFrac) + endFrac
      const rootFlare = level === 0 && f < 0.18 ? 1 + (0.18 - f) * 1.35 : 1.0
      const rad = Math.max(0.0016, rad0 * taper * rootFlare)
      radii.push(rad)
    }

    // Route geometry into proper material / shadow buffer
    const isTerminal = level === maxLevel
    const majorCut = detail === 'hero' ? 3 : maxLevel // mid/low combine branches cleanly to save draw calls!
    if (isBirch && level === 0) {
      trunkBuf.addTube(pts, radii, sides, 0.35, false)
    } else if (level <= majorCut) {
      // Hero skeleton levels cast crisp shadows; mid/low keep all branches in 1 fast buffer
      const tipClose = isTerminal || (detail !== 'hero' && level === maxLevel)
      majorBuf.addTube(pts, radii, sides, 0.6, tipClose)
    } else {
      // Hero fine twigs (levels 4..6, 2-5mm): castShadow=false, ultra-dense filigree
      const tipClose = isTerminal || (detail === 'hero' && level === 5)
      twigsBuf.addTube(pts, radii, sides, 1.0, tipClose)
    }

    if (level === 2 && shedAnchors.length < 4 && cy > height * 0.45) {
      shedAnchors.push([cx, cy, cz])
    }

    if (level >= maxLevel) return

    // Calibrated branching factor keeping high < 800k and low < 150k tris:
    // Hero (7 levels 0..6): ~3700 fine twigs per foreground tree (~22k tris)
    // Mid  (4 levels 0..3): clean distant silhouette without heavy terminal level (~2.6k tris)
    // Low  (4 levels 0..3 with 3-tri shoots): ~680 tris
    let childCount
    if (detail === 'hero') {
      if (level === 0) childCount = isBirch ? 7 : 6
      else if (level === 1) childCount = 3
      else if (level === 2) childCount = 3
      else if (level === 3) childCount = 3
      else if (level === 4) childCount = 3
      else childCount = 3 // level 5 -> ~2400 fine level-6 shoots
    } else if (detail === 'mid') {
      if (level === 0) childCount = isBirch ? 7 : 6
      else if (level === 1) childCount = 3
      else childCount = 3
    } else {
      if (level === 0) childCount = 6
      else if (level === 1) childCount = 3
      else childCount = 2
    }

    let az = azimSeed
    for (let c = 0; c < childCount; c++) {
      // Placement fraction along parent limb
      let frac
      if (level === 0) {
        const startF = isBirch ? 0.3 : 0.25
        frac = startF + (c / Math.max(1, childCount - 1)) * (0.96 - startF)
        // Slightly jitter placement while keeping balanced vertical fill
        frac = Math.min(0.98, Math.max(startF, frac + (r() - 0.5) * 0.05))
      } else {
        const startF = level === 1 ? 0.26 : 0.22
        frac = startF + ((c + 0.35 + r() * 0.35) / childCount) * (0.98 - startF)
        frac = Math.min(0.99, frac)
      }

      // Interpolate exact point, parent radius, and tangent along parent curve
      const fIdx = frac * segs
      const i0 = Math.min(segs - 1, Math.floor(fIdx))
      const tLocal = fIdx - i0
      const p0 = pts[i0],
        p1 = pts[i0 + 1]
      const ox = p0[0] + (p1[0] - p0[0]) * tLocal
      const oy = p0[1] + (p1[1] - p0[1]) * tLocal
      const oz = p0[2] + (p1[2] - p0[2]) * tLocal
      const parentR = radii[i0] + (radii[i0 + 1] - radii[i0]) * tLocal
      const pDir = segDirs[i0]

      // Build orthonormal basis around parent tangent
      tmpDir.set(pDir[0], pDir[1], pDir[2]).normalize()
      tmpSide.crossVectors(tmpDir, Math.abs(tmpDir.y) < 0.92 ? _up : _rightFallback).normalize()
      tmpBin.crossVectors(tmpDir, tmpSide).normalize()

      // Golden angle around parent axis + alternating sides (plus maple paired-opposite feel)
      if (isMaple && level >= 2 && c % 2 === 1) {
        az += Math.PI + (r() - 0.5) * 0.35
      } else {
        az += GOLDEN_ANGLE + (r() - 0.5) * 0.28
      }

      // Branch departure angle strictly 25-50 degrees (0.44..0.87 rad)
      const degMin = level === 0 ? 30 : 25
      const degMax = level === 0 ? 48 : 50
      const spreadAngle = (degMin + r() * (degMax - degMin)) * (Math.PI / 180)

      const cosS = Math.cos(spreadAngle)
      const sinS = Math.sin(spreadAngle)
      const ca = Math.cos(az)
      const sa = Math.sin(az)

      tmpChild.set(
        tmpDir.x * cosS + (tmpSide.x * ca + tmpBin.x * sa) * sinS,
        tmpDir.y * cosS + (tmpSide.y * ca + tmpBin.y * sa) * sinS,
        tmpDir.z * cosS + (tmpSide.z * ca + tmpBin.z * sa) * sinS,
      )
      // Slight upward bias on lower skeleton limbs so they don't dive into the ground
      if (level <= 1 && tmpChild.y < 0.15) tmpChild.y = 0.18 + r() * 0.28
      tmpChild.normalize()

      // Child base radius: 0.55-0.70 of parent radius at attachment point
      let childR = parentR * (0.55 + r() * 0.15)
      // Clamp fine levels 5 & 6 into authentic 2-5mm diameter range (radius 1.0..2.8mm)
      if (level + 1 === 5) childR = Math.min(Math.max(childR, 0.0022), 0.0048)
      if (level + 1 === 6) childR = Math.min(Math.max(childR, 0.0012), 0.0026)

      // Child length proportional to parent & crown envelope (fuller mid-crown on round trees)
      let lenScale
      if (level === 0) {
        const crownEnv = isBirch
          ? 1.12 - frac * 0.62
          : Math.sin(Math.min(1, (frac - 0.12) / 0.88) * Math.PI * 0.88) * 0.92 + 0.34
        lenScale = (isBirch ? 0.34 : 0.48) * crownEnv * (0.84 + r() * 0.32)
      } else if (level === 1) {
        lenScale = (0.64 - frac * 0.24) * (0.82 + r() * 0.34)
      } else if (level === 2) {
        lenScale = (0.66 - frac * 0.2) * (0.8 + r() * 0.36)
      } else if (level === 3) {
        lenScale = (0.62 - frac * 0.18) * (0.82 + r() * 0.34)
      } else if (level === 4) {
        lenScale = (isBirch ? 0.72 : 0.58) * (0.78 + r() * 0.4)
      } else {
        lenScale = (isBirch ? 0.68 : 0.54) * (0.72 + r() * 0.48)
      }
      const childLen = Math.max(0.14, len * lenScale)

      // Add a small sculpted 3D snow clump inside upper-facing branch forks on foreground hero trees
      if (level <= 2 && detail === 'hero' && r() < (level === 0 ? 0.82 : 0.48)) {
        const cr = Math.max(0.032, childR * 1.45)
        crotchSnow.addSnowClump(
          ox + tmpChild.x * cr * 0.55,
          oy + cr * 0.65,
          oz + tmpChild.z * cr * 0.55,
          cr * (1.2 + r() * 0.5),
          cr * (0.55 + r() * 0.25),
          cr * (1.1 + r() * 0.5),
          r,
        )
      }

      growBranch([ox, oy, oz], tmpChild.clone(), childLen, childR, level + 1, az + GOLDEN_ANGLE)
    }

    // Continuation leader shoot on trunk and primary skeleton limbs (keeps natural apical flow)
    if (level <= 1 && level < maxLevel) {
      const tip = pts[segs]
      const tipDir = segDirs[segs - 1]
      tmpChild
        .set(
          tipDir[0] + (r() - 0.5) * 0.25,
          tipDir[1] + (isBirch && level >= 3 ? -0.25 : 0.14),
          tipDir[2] + (r() - 0.5) * 0.25,
        )
        .normalize()
      const leadR = Math.max(0.0014, radii[segs] * 0.72)
      const leadLen = Math.max(0.18, len * (level === 0 ? 0.28 : 0.46))
      growBranch(tip, tmpChild.clone(), leadLen, leadR, level + 1, az + GOLDEN_ANGLE)
    }
  }

  // Slight natural lean at trunk base
  const initDir = new THREE.Vector3((r() - 0.5) * 0.08, 1.0, (r() - 0.5) * 0.08).normalize()
  growBranch([0, -0.15, 0], initDir, height, baseRadius, 0, r() * Math.PI * 2)

  return {
    trunkGeo: isBirch ? trunkBuf.toGeometry() : null,
    majorGeo: majorBuf.toGeometry(),
    twigsGeo: twigsBuf.toGeometry(),
    crotchSnowGeo: crotchSnow.toGeometry(),
    height,
    baseRadius,
    shedAnchors,
    twigCount,
  }
}

/**
 * Builds a complete jagged, asymmetric snow-laden spruce prototype (2 buffers:
 * dark trunk + layered drooping needle boughs with vertex shading, and thick
 * sculpted 3D snow pillows resting on top of each bough leaving dark gaps between tiers).
 */
function buildSprucePrototype(seed = 800, detail = 'high') {
  const r = rng(seed)
  const needlePos = [],
    needleNorm = [],
    needleUv = [],
    needleCol = [],
    needleIdx = []
  const snowPos = [],
    snowNorm = [],
    snowUv = [],
    snowIdx = []

  const height = 8.4 + r() * 1.4
  const baseR = 0.17 + r() * 0.03

  // Helper to append a deformed box/pillow mesh into target buffer arrays
  const addBox = (
    pos,
    norm,
    uv,
    idx,
    col,
    w,
    h,
    d,
    m4,
    colorRGB = null,
    deformFn = null,
    sx = 1,
    sy = 1,
    sz = 1,
  ) => {
    const g = new THREE.BoxGeometry(w, h, d, sx, sy, sz)
    const gp = g.attributes.position
    if (deformFn) {
      for (let i = 0; i < gp.count; i++) {
        deformFn(gp, i, w, h, d)
      }
      g.computeVertexNormals()
    }
    g.applyMatrix4(m4)
    const gn = g.attributes.normal
    const gu = g.attributes.uv
    const gi = g.index
    const base = pos.length / 3
    for (let i = 0; i < gp.count; i++) {
      pos.push(gp.getX(i), gp.getY(i), gp.getZ(i))
      norm.push(gn.getX(i), gn.getY(i), gn.getZ(i))
      uv.push(gu.getX(i), gu.getY(i))
      if (col) col.push(colorRGB[0], colorRGB[1], colorRGB[2])
    }
    for (let i = 0; i < gi.count; i++) idx.push(base + gi.getX(i))
    g.dispose()
  }

  // Central dark tapered trunk (visible inside dark gaps between tiers)
  const trunkG = new THREE.CylinderGeometry(baseR * 0.12, baseR, height * 0.94, 6, 3)
  trunkG.translate(0, height * 0.45, 0)
  const tp = trunkG.attributes.position
  const tn = trunkG.attributes.normal
  const tu = trunkG.attributes.uv
  const ti = trunkG.index
  for (let i = 0; i < tp.count; i++) {
    needlePos.push(tp.getX(i), tp.getY(i), tp.getZ(i))
    needleNorm.push(tn.getX(i), tn.getY(i), tn.getZ(i))
    needleUv.push(tu.getX(i), tu.getY(i))
    needleCol.push(0.24, 0.19, 0.16) // dark brown spruce bark
  }
  for (let i = 0; i < ti.count; i++) needleIdx.push(ti.getX(i))
  trunkG.dispose()

  // Irregular whorls with distinct dark vertical spacing between tiers (lean segment counts!)
  const whorls = detail === 'high' ? 9 : 6
  const _m = new THREE.Matrix4()
  const _q = new THREE.Quaternion()
  const _e = new THREE.Euler()
  const _p = new THREE.Vector3()
  const _s = new THREE.Vector3(1, 1, 1)

  for (let w = 0; w < whorls; w++) {
    const f = w / (whorls - 1) // 0 bottom .. 1 near crown tip
    // Distinct spacing leaves dark shadowed gaps between tiers
    const wy = height * (0.11 + f * 0.81) + (r() - 0.5) * 0.14
    // Irregular non-conical width profile (broken silhouette)
    const tierVar = 0.78 + r() * 0.44
    const tierReach = (2.35 * Math.pow(1 - f * 0.82, 0.92) + 0.24) * tierVar
    const count = Math.max(4, Math.round((6.6 - f * 2.8) * (detail === 'high' ? 1.0 : 0.72)))
    const azOff = w * GOLDEN_ANGLE + r() * 0.5

    for (let k = 0; k < count; k++) {
      const az = azOff + (k / count) * Math.PI * 2 + (r() - 0.5) * 0.36
      // Strong per-bough asymmetry so silhouette is ragged and alive
      const bLen = tierReach * (0.68 + r() * 0.56)
      const ca = Math.sin(az)
      const sa = Math.cos(az)
      const segs = detail === 'high' ? 3 : 2

      for (let s = 0; s < segs; s++) {
        const t0 = s / segs
        const t1 = (s + 1) / segs
        const tm = (t0 + t1) * 0.5
        // Heavy winter droop in the middle of the bough, gentle upturned tip
        const droop =
          -Math.sin(tm * Math.PI * 0.85) * bLen * (0.28 - f * 0.1) - tm * bLen * (0.16 - f * 0.12)
        const segLen = (bLen / segs) * 1.22
        const segW = bLen * (0.38 * (1 - tm * 0.52)) * (0.85 + r() * 0.3)
        const pitch = (0.34 - f * 0.18) * (1 - tm * 0.65) + (tm > 0.7 ? -0.16 : 0)

        const bx = ca * (tm * bLen)
        const by = wy + droop
        const bz = sa * (tm * bLen)

        // Dark underside / rich spruce green needle cluster (darker underneath to emphasize dark tier gaps!)
        const shade = 0.52 + f * 0.35 + tm * 0.18
        const needleRGB = [0.09 * shade, 0.18 * shade, 0.12 * shade]

        _e.set(pitch, az, (r() - 0.5) * 0.18, 'YXZ')
        _q.setFromEuler(_e)
        _p.set(bx, by, bz)
        _m.compose(_p, _q, _s)

        addBox(
          needlePos,
          needleNorm,
          needleUv,
          needleIdx,
          needleCol,
          segW,
          0.12 * (1 - tm * 0.25),
          segLen,
          _m,
          needleRGB,
          detail === 'high'
            ? (gp, i, ww, hh, dd) => {
                const x = gp.getX(i),
                  y = gp.getY(i),
                  z = gp.getZ(i)
                const edge = Math.abs(x) / (ww * 0.5 + 1e-4)
                gp.setXYZ(i, x * (0.86 + 0.28 * Math.sin(z * 14 + i)), y - edge * 0.04, z)
              }
            : null,
          detail === 'high' ? 2 : 1,
          1,
          1,
        )

        // Side frond shoots for ragged feathering
        if (detail === 'high' && s < segs - 1) {
          for (const side of [-1, 1]) {
            _e.set(pitch + 0.1, az + side * (0.55 + r() * 0.22), side * -0.22, 'YXZ')
            _q.setFromEuler(_e)
            _p.set(
              bx + Math.cos(az) * side * segW * 0.38,
              by - 0.04,
              bz - Math.sin(az) * side * segW * 0.38,
            )
            _m.compose(_p, _q, _s)
            addBox(
              needlePos,
              needleNorm,
              needleUv,
              needleIdx,
              needleCol,
              segW * 0.42,
              0.09,
              segLen * 0.85,
              _m,
              [0.07 * shade, 0.14 * shade, 0.09 * shade],
              null,
              1,
              1,
              1,
            )
          }
        }

        // Thick sculpted 3D snow pillow resting on upper face of drooping bough (with gaps!)
        if (r() > 0.12) {
          const snowThick = (0.14 + r() * 0.09) * (1 - tm * 0.32) * (1 - f * 0.25)
          _e.set(pitch, az, (r() - 0.5) * 0.14, 'YXZ')
          _q.setFromEuler(_e)
          _p.set(bx, by + 0.075 + snowThick * 0.35, bz)
          _m.compose(_p, _q, _s)

          addBox(
            snowPos,
            snowNorm,
            snowUv,
            snowIdx,
            null,
            segW * 1.08,
            snowThick,
            segLen * 0.96,
            _m,
            null,
            (gp, i, ww, hh, dd) => {
              const x = gp.getX(i),
                y = gp.getY(i),
                z = gp.getZ(i)
              const nx = x / (ww * 0.5 + 1e-4)
              const nz = z / (dd * 0.5 + 1e-4)
              const r2 = Math.min(1, nx * nx * 0.72 + nz * nz * 0.72)
              const dome = Math.pow(Math.max(0, 1 - r2), 0.55)
              // Rounded thick pillow on top, hugging the bough underneath
              const ny = y > 0 ? y * (0.25 + 0.95 * dome) : y * (0.6 + 0.4 * r2)
              gp.setXYZ(i, x * (0.9 + 0.14 * dome), ny, z * (0.92 + 0.1 * dome))
            },
            2,
            1,
            detail === 'high' ? 2 : 1,
          )
        }
      }
    }
  }

  // Asymmetric jagged top crown leader + snow cap
  for (let t = 0; t < 4; t++) {
    const a = t * 1.57 + r() * 0.5
    _e.set(-0.95, a, 0, 'YXZ')
    _q.setFromEuler(_e)
    _p.set(Math.sin(a) * 0.08, height * 0.93, Math.cos(a) * 0.08)
    _m.compose(_p, _q, _s)
    addBox(
      needlePos,
      needleNorm,
      needleUv,
      needleIdx,
      needleCol,
      0.24,
      0.1,
      0.62,
      _m,
      [0.09, 0.18, 0.12],
      null,
    )
    _p.y += 0.07
    _m.compose(_p, _q, _s)
    addBox(snowPos, snowNorm, snowUv, snowIdx, null, 0.22, 0.09, 0.48, _m, null, null)
  }

  const needleGeo = new THREE.BufferGeometry()
  needleGeo.setAttribute('position', new THREE.Float32BufferAttribute(needlePos, 3))
  needleGeo.setAttribute('normal', new THREE.Float32BufferAttribute(needleNorm, 3))
  needleGeo.setAttribute('uv', new THREE.Float32BufferAttribute(needleUv, 2))
  needleGeo.setAttribute('color', new THREE.Float32BufferAttribute(needleCol, 3))
  needleGeo.setIndex(needleIdx)
  needleGeo.computeBoundingSphere()

  const snowGeo = new THREE.BufferGeometry()
  snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(snowPos, 3))
  snowGeo.setAttribute('normal', new THREE.Float32BufferAttribute(snowNorm, 3))
  snowGeo.setAttribute('uv', new THREE.Float32BufferAttribute(snowUv, 2))
  snowGeo.setIndex(snowIdx)
  snowGeo.computeBoundingSphere()

  return { needleGeo, snowGeo, height, baseR }
}

export function createTrees(scene, mats, U, tracker, quality = 'high') {
  const r = rng(923)
  const group = new THREE.Group()
  group.name = 'winterTrees'
  scene.add(group)

  // Clone tree materials preserving existing onBeforeCompile patches (atmoFog + bark/snow craft)
  const makeWindMat = (baseMat, amp) => {
    const m = baseMat.clone()
    m.onBeforeCompile = baseMat.onBeforeCompile
    m.userData = { fxKey: baseMat.userData.fxKey || '' }
    windPatch(m, U, amp)
    tracker.mat(m)
    return m
  }
  const windAmp = 0.048
  const birchTrunkMat = makeWindMat(mats.birchBark, windAmp)
  const birchBranchMat = makeWindMat(mats.elmBark, windAmp)
  const birchTwigMat = makeWindMat(mats.birchTwigBark, windAmp)
  const elmMajorMat = makeWindMat(mats.elmBark, windAmp)
  const elmTwigMat = makeWindMat(mats.elmTwigBark, windAmp)
  const spruceMat = makeWindMat(mats.spruceNeedle, windAmp * 0.65)
  const snowTreeMat = makeWindMat(mats.treeSnowCap, windAmp)
  const snowSpruceMat = makeWindMat(mats.treeSnowCap, windAmp * 0.65)

  const depthTree = tracker.mat(
    new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }),
  )
  windPatch(depthTree, U, windAmp)
  const depthSpruce = tracker.mat(
    new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }),
  )
  windPatch(depthSpruce, U, windAmp * 0.65)

  const cast = quality === 'high'
  const kit = new Kit(tracker)

  // ---- Build 4 unique deciduous prototypes (Hero for near plan + Mid for far plan) ----
  const protoSpecs = [
    { key: 'birchA', species: 'birch', seed: 1011 },
    { key: 'birchB', species: 'birch', seed: 2027 },
    { key: 'elmA', species: 'elm', seed: 3041 },
    { key: 'mapleA', species: 'maple', seed: 4057 },
  ]

  const heroProtos = {}
  const midProtos = {}

  for (const sp of protoSpecs) {
    const isBirch = sp.species === 'birch'
    if (quality === 'high') {
      const hp = buildDeciduousPrototype({ species: sp.species, seed: sp.seed, detail: 'hero' })
      heroProtos[sp.key] = hp
      if (isBirch && hp.trunkGeo) {
        kit.def(`${sp.key}_hTrunk`, hp.trunkGeo, birchTrunkMat, {
          cast: true,
          receive: true,
          depth: depthTree,
        })
      }
      if (hp.majorGeo) {
        kit.def(`${sp.key}_hMajor`, hp.majorGeo, isBirch ? birchBranchMat : elmMajorMat, {
          cast: true,
          receive: true,
          depth: depthTree,
        })
      }
      if (hp.twigsGeo) {
        // Fine 2-5mm twigs: never cast aliased shadows, keeps shadow pass super fast!
        kit.def(`${sp.key}_hTwigs`, hp.twigsGeo, isBirch ? birchTwigMat : elmTwigMat, {
          cast: false,
          receive: true,
        })
      }
      if (hp.crotchSnowGeo) {
        kit.def(`${sp.key}_hSnow`, hp.crotchSnowGeo, snowTreeMat, { cast: false, receive: true })
      }
    }

    if (sp.key === 'birchB') continue // reuse birchA_mid with varied yaw/scale to keep draw calls lean
    const mp = buildDeciduousPrototype({
      species: sp.species,
      seed: sp.seed + 500,
      detail: quality === 'high' ? 'mid' : 'low',
    })
    midProtos[sp.key] = mp
    if (isBirch && mp.trunkGeo) {
      kit.def(`${sp.key}_mTrunk`, mp.trunkGeo, birchTrunkMat, { cast: false, receive: true })
    }
    if (mp.majorGeo) {
      const matM = isBirch ? birchBranchMat : elmMajorMat
      kit.def(`${sp.key}_mMajor`, mp.majorGeo, matM, { cast: false, receive: true })
    }
    if (mp.twigsGeo) {
      kit.def(`${sp.key}_mTwigs`, mp.twigsGeo, isBirch ? birchTwigMat : elmTwigMat, {
        cast: false,
        receive: true,
      })
    }
  }

  // ---- Build 2 unique ragged snow-laden spruce prototypes ----
  const spA = buildSprucePrototype(8101, quality)
  const spB = buildSprucePrototype(8209, quality)
  kit.def('spruceA_n', spA.needleGeo, spruceMat, { cast, receive: true, depth: depthSpruce })
  kit.def('spruceA_s', spA.snowGeo, snowSpruceMat, { cast: false, receive: true })
  kit.def('spruceB_n', spB.needleGeo, spruceMat, { cast, receive: true, depth: depthSpruce })
  kit.def('spruceB_s', spB.snowGeo, snowSpruceMat, { cast: false, receive: true })

  const treeColliders = []
  const shedPoints = []

  function placeDeciduous(x, z, protoKey, scale, yaw, leanX, leanZ, isHero, recordShed) {
    const baseY = yardHeight(x, z) - 0.12
    const useHero = isHero && quality === 'high'
    const midKey = protoKey === 'birchB' && !useHero ? 'birchA' : protoKey
    const proto = useHero ? heroProtos[protoKey] : midProtos[midKey]
    const isBirch = protoKey.startsWith('birch')
    const sx = scale * (0.94 + r() * 0.12)
    const sy = scale * (0.92 + r() * 0.16)
    const sz = scale * (0.94 + r() * 0.12)
    const m = placeEuler(x, baseY, z, leanZ, yaw, leanX, sx, sy, sz)

    treeColliders.push({
      x,
      z,
      yMin: baseY,
      yMax: baseY + proto.height * sy * 0.85,
      r: proto.baseRadius * sx * 1.45 + 0.16,
    })

    if (useHero) {
      if (isBirch && proto.trunkGeo) kit.add(`${protoKey}_hTrunk`, m)
      if (proto.majorGeo) kit.add(`${protoKey}_hMajor`, m)
      if (proto.twigsGeo) kit.add(`${protoKey}_hTwigs`, m)
      if (proto.crotchSnowGeo) kit.add(`${protoKey}_hSnow`, m)
    } else {
      if (isBirch && proto.trunkGeo) kit.add(`${midKey}_mTrunk`, m)
      if (proto.majorGeo) kit.add(`${midKey}_mMajor`, m)
      if (proto.twigsGeo) kit.add(`${midKey}_mTwigs`, m)
    }

    if (recordShed && proto.shedAnchors.length) {
      const a = proto.shedAnchors[0]
      const v = new THREE.Vector3(a[0], a[1], a[2]).applyMatrix4(m)
      shedPoints.push(v)
    }
  }

  function placeSpruce(x, z, variant, scale, yaw, recordShed) {
    const baseY = yardHeight(x, z) - 0.14
    const proto = variant === 0 ? spA : spB
    const k = variant === 0 ? 'spruceA' : 'spruceB'
    const sx = scale * (0.94 + r() * 0.12)
    const sy = scale * (0.92 + r() * 0.16)
    const m = placeEuler(x, baseY, z, (r() - 0.5) * 0.04, yaw, (r() - 0.5) * 0.04, sx, sy, sx)

    treeColliders.push({
      x,
      z,
      yMin: baseY,
      yMax: baseY + proto.height * sy * 0.9,
      r: proto.baseR * sx * 2.2 + 0.35,
    })
    kit.add(`${k}_n`, m)
    kit.add(`${k}_s`, m)

    if (recordShed) {
      shedPoints.push(
        new THREE.Vector3(
          x + Math.sin(yaw) * 1.1 * sx,
          baseY + proto.height * sy * 0.45,
          z + Math.cos(yaw) * 1.1 * sx,
        ),
      )
    }
  }

  // ---- Hand-crafted foreground & hero midground composition ----
  // Foreground branches enter softly from the LEFT and RIGHT frame edges in `out` & `window`
  // WITHOUT blocking the hero car (1.5, -21.8) or the sunset & CHP smokestacks!
  const heroPlacements = [
    // Far-left foreground weeping birch: fine drooping twigs frame upper-left edge cleanly
    { x: -7.1, z: -11.2, key: 'birchA', sc: 1.06, yaw: 0.45, lx: -0.06, lz: 0.02, shed: true },
    // Far-right foreground round-crowned maple: lush fine branches enter from right edge cleanly
    { x: 9.2, z: -11.4, key: 'mapleA', sc: 1.04, yaw: 2.2, lx: 0.06, lz: 0.02, shed: true },
    // Outer left midground elm framing wide/window left side
    { x: -13.6, z: -13.8, key: 'elmA', sc: 1.02, yaw: 1.1, lx: 0.02, lz: -0.02, shed: true },
    // Outer right midground birch
    { x: 14.5, z: -13.6, key: 'birchB', sc: 1.05, yaw: 3.7, lx: -0.03, lz: 0.01, shed: true },
    // Center-right yard elm behind driveway (visible nicely in out/window/car, clear of sunset gap)
    { x: 10.6, z: -31.8, key: 'elmA', sc: 1.06, yaw: 4.15, lx: -0.02, lz: 0.02, shed: true },
    // Midground birch right of playground (clear of sun & CHP stacks at x < -3)
    { x: 3.8, z: -36.2, key: 'birchA', sc: 1.08, yaw: 1.85, lx: 0.02, lz: -0.02, shed: true },
    // Midground maple right of birch
    { x: 16.8, z: -30.5, key: 'mapleA', sc: 1.0, yaw: 5.1, lx: -0.02, lz: 0.01, shed: true },
    // Mid-left birch behind playground left corner (stays left of the sun ray)
    { x: -17.5, z: -31.2, key: 'birchB', sc: 1.1, yaw: 0.85, lx: 0.03, lz: 0.02, shed: true },
    // Mid-left elm
    { x: -21.8, z: -36.8, key: 'elmA', sc: 1.08, yaw: 2.95, lx: 0.01, lz: -0.02, shed: false },
  ]

  const placed = []
  for (const hp of heroPlacements) {
    placeDeciduous(hp.x, hp.z, hp.key, hp.sc, hp.yaw, hp.lx, hp.lz, true, hp.shed)
    placed.push([hp.x, hp.z])
  }

  // Hand-placed ragged snow-laden spruces (kept clear of transformer booth's sunlit left wall!)
  const heroSpruces = [
    { x: 13.6, z: -42.5, v: 0, sc: 1.06, yaw: 0.9, shed: true },
    { x: -18.5, z: -20.5, v: 1, sc: 1.02, yaw: 2.4, shed: true },
    { x: -24.5, z: -31.5, v: 0, sc: 1.12, yaw: 4.1, shed: false },
    { x: 25.5, z: -14.2, v: 1, sc: 1.0, yaw: 1.7, shed: false },
    { x: -13.2, z: -43.2, v: 1, sc: 0.98, yaw: 3.3, shed: false },
  ]
  for (const hs of heroSpruces) {
    placeSpruce(hs.x, hs.z, hs.v, hs.sc, hs.yaw, hs.shed)
    placed.push([hs.x, hs.z])
  }

  // ---- Procedural perimeter winter grove (total ~52 on high, ~26 on low) ----
  const targetTotal = quality === 'high' ? 52 : 26

  // Streetlamp pole coordinates to keep trees clear so trunks are never over-lit yellow by lamps
  const lampAvoid = [
    [-24.0, -17.4],
    [-12.6, -17.3],
    [14.6, -17.3],
    [26.5, -17.6],
    [-13.0, -27.5],
    [3.5, -27.5],
    [17.5, -27.2],
    [-6.5, -44.2],
    [11.5, -44.2],
  ]

  const isSpotValid = (x, z) => {
    if (z > -11.0 || z < -76) return false
    // Keep clear of streetlamps (especially center lamp (3.5, -27.5) so birch is never blown out yellow!)
    for (let i = 0; i < lampAvoid.length; i++) {
      if (Math.hypot(x - lampAvoid[i][0], z - lampAvoid[i][1]) < 4.2) return false
    }
    // Keep foreground window/out center corridor (car & near yard) completely clear
    if (x > -5.5 && x < 7.5 && z > -28.0) return false
    // Keep golden sunset + CHP smokestack sightline from window/out clear of obstructing trunks
    const sunCorridorX = 1.3 + (z + 2.6) * 0.306
    if (z < -13 && Math.abs(x - sunCorridorX) < 5.6) return false
    if (x > -24 && x < -2.5 && z < -34) return false
    // Clear of driveway & plowed snowbanks
    if (Math.abs(z - drivewayZ(x)) < 5.2) return false
    // Clear of far road
    if (Math.abs(z + 49.5) < 4.6) return false
    // Clear of hero car & car camera sightline
    if (Math.hypot(x - HERO_CAR_POS.x, z - HERO_CAR_POS.z) < 6.4) return false
    if (Math.hypot(x + 1.5, z + 14.0) < 4.6) return false
    // Clear of children's playground
    if (x > -14.8 && x < -0.5 && z > -41.5 && z < -28.0) return false
    // Clear of brick transformer booth & its sunlit side
    if (Math.hypot(x - 21.5, z + 36.5) < 6.8) return false
    // Clear of panel buildings
    if (x > -5 && x < 37 && z < -51 && z > -68) return false
    if (x > -66 && x < -25 && z < -54 && z > -73) return false
    if (x > 37 && z > -58 && z < -14) return false
    if (x < -36 && z > -50 && z < -8) return false
    // Clear of parked cars
    for (let i = 0; i < PARKED_CARS.length; i++) {
      if (Math.hypot(x - PARKED_CARS[i].x, z - PARKED_CARS[i].z) < 4.0) return false
    }
    // Minimum spacing between trees
    for (let i = 0; i < placed.length; i++) {
      if (Math.hypot(x - placed[i][0], z - placed[i][1]) < 4.8) return false
    }
    return true
  }

  const keys = ['birchA', 'birchB', 'elmA', 'mapleA']
  let attempts = 0
  let spruceCount = heroSpruces.length
  const maxSpruces = quality === 'high' ? 9 : 6

  while (placed.length < targetTotal && attempts < 1400) {
    attempts++
    const x = (r() - 0.5) * 86
    const z = -11.5 - r() * 62
    if (!isSpotValid(x, z)) continue
    placed.push([x, z])

    const sc = 0.8 + r() * 0.42
    const yaw = r() * Math.PI * 2
    const nearShed = z > -42 && Math.abs(x) < 22 && shedPoints.length < 18
    if (spruceCount < maxSpruces && r() < 0.14) {
      placeSpruce(x, z, spruceCount % 2, sc, yaw, nearShed)
      spruceCount++
    } else {
      const pKey = keys[Math.floor(r() * keys.length)]
      placeDeciduous(x, z, pKey, sc, yaw, (r() - 0.5) * 0.08, (r() - 0.5) * 0.08, false, nearShed)
    }
  }

  kit.build(group)

  return {
    group,
    treeColliders,
    shedPoints,
    treeCount: placed.length,
    instanceCount: kit.totalCount(),
  }
}
