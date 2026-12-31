// Sculpted unbranded lofted winter sedan (38 longitudinal stations x 28 cross-section points,
// true recessed wheel arches, side sills, A/B/C pillars, sloped frosted windows with wipers,
// handles, aerodynamic mirrors, slatted grille, bumpers, muffler, 5-spoke alloys, thin 3-6cm
// ragged conformal snow with wind drift), multi-faceted headlights with snowflake-filled cones
// & twin road light pools, dark broken headlight socket with 8 thick ragged shards, plus
// deterministic shatter physics (96 glinting glass shards, 48 sparks, snow impact puff,
// 4-flicker death, suspension rock, 14s auto-repair) and shared simplified parked-car loft.
import * as THREE from 'three'
import {
  HERO_CAR_POS,
  HERO_CAR_YAW,
  lathe,
  rng,
  safeMerge,
  smoothstep,
  yardHeight,
} from './utils.js'

const SHARDS_PER_LIGHT = 96 // 48 triangular + 48 quadrilateral plates per headlight
const SPARKS_PER_LIGHT = 48 // 40+ sparks on impact
const PUFFS_PER_LIGHT = 12 // Compact subtle snow puff (<= 0.4m, <= 0.35 alpha, <= 0.5s)
const FLICKER_DURATION = 0.35
const REPAIR_START = 14.0
const REPAIR_END = 15.8

// ------------------------------------------------------------------ Shared Sedan Surface Functions
const WHEEL_ZF = 1.36
const WHEEL_ZR = -1.34
const WHEEL_Y = 0.34
const ARCH_R = 0.395

/** Smoothly evaluates sedan lower body profile metrics at longitudinal coordinate z in [-2.28, 2.34]. */
function evalSedanProfile(z) {
  // Ground clearance: flat sills in middle, gentle approach/departure upsweep at bumpers
  const frontLift = smoothstep(1.75, 2.34, z) * 0.14
  const rearLift = smoothstep(-1.72, -2.28, z) * 0.15
  const lowY = 0.21 + frontLift + rearLift

  // Beltline height (shoulder edge along fenders & doors)
  let beltY
  if (z > 1.05) {
    // Hood slopes gently down toward rounded nose
    const t = (z - 1.05) / (2.34 - 1.05)
    beltY = 0.94 - 0.14 * Math.pow(t, 1.45) - 0.22 * smoothstep(0.76, 1.0, t)
  } else if (z >= -1.42) {
    // Subtle dynamic wedge beltline along cabin
    const t = (1.05 - z) / (1.05 + 1.42)
    beltY = 0.94 + 0.06 * t
  } else {
    // Rear trunk deck rounding down into rear bumper
    const t = (-1.42 - z) / (2.28 - 1.42)
    beltY = 1.0 - 0.07 * Math.pow(t, 1.3) - 0.24 * smoothstep(0.72, 1.0, t)
  }

  // Center crown height (gently domed hood & trunk center)
  const dome = z > -2.18 && z < 2.24 ? 0.042 * (1 - smoothstep(1.85, 2.26, Math.abs(z))) : 0.0
  const topY = beltY + dome

  // Half-width along length: muscular hips, gentle plan-view taper at nose & tail
  const noseTaper = smoothstep(1.35, 2.34, z)
  const tailTaper = smoothstep(-1.38, -2.28, z)
  // Subtle wheel-arch haunch flare
  const flareF = Math.exp(-Math.pow((z - WHEEL_ZF) / 0.42, 2)) * 0.022
  const flareR = Math.exp(-Math.pow((z - WHEEL_ZR) / 0.44, 2)) * 0.026
  const halfW =
    (0.9 + flareF + flareR) * (1 - 0.16 * noseTaper * noseTaper - 0.14 * tailTaper * tailTaper)

  // Plan-view corner rounding at the very tips
  const tipFront = smoothstep(2.14, 2.34, z)
  const tipRear = smoothstep(-2.08, -2.28, z)
  const tipShrink = 1 - 0.36 * tipFront * tipFront - 0.32 * tipRear * tipRear

  return { lowY, beltY, topY, halfW: halfW * tipShrink }
}

/** Evaluates upper cabin (greenhouse) roof height and half-width for z in [-1.52, 1.10]. */
function evalCabinProfile(z) {
  let y, hw
  if (z > 0.44) {
    // Sloped A-pillar / windshield
    const t = Math.max(0, Math.min(1, (1.1 - z) / (1.1 - 0.44)))
    y = 0.93 + 0.5 * Math.pow(t, 0.88)
    hw = 0.84 - 0.19 * Math.pow(t, 0.9)
  } else if (z >= -0.82) {
    // Gently arched sedan roof
    const mid = (z + 0.19) / 0.63 // -1..1
    y = 1.49 - 0.055 * mid * mid
    hw = 0.65 - 0.015 * mid * mid
  } else {
    // Sloped C-pillar / fastback rear glass
    const t = Math.max(0, Math.min(1, (z + 1.52) / (-0.82 + 1.52)))
    y = 0.96 + 0.47 * Math.pow(t, 0.85)
    hw = 0.84 - 0.19 * Math.pow(t, 0.9)
  }
  return { y, hw }
}

/**
 * Evaluates wheel arch cutout height at z (returns 0 outside arch zones).
 */
function archCutoutY(z) {
  const dzF = Math.abs(z - WHEEL_ZF)
  if (dzF < ARCH_R) {
    return WHEEL_Y + Math.sqrt(Math.max(0, ARCH_R * ARCH_R - dzF * dzF))
  }
  const dzR = Math.abs(z - WHEEL_ZR)
  if (dzR < ARCH_R) {
    return WHEEL_Y + Math.sqrt(Math.max(0, ARCH_R * ARCH_R - dzR * dzR))
  }
  return 0
}

/**
 * Builds a smooth lofted lower sedan chassis from `stations` along Z and `ringPts`
 * (28 for hero, 16 for parked) around each cross-section, with true recessed wheel arches.
 * Winding verified: section CCW from +Z, stations -Z -> +Z => (a, b, c, b, d, c) faces outward!
 */
function buildLoftedLowerBody(stations, halfPts = 14) {
  const ringPts = halfPts * 2 // closed ring: 0..ringPts (last wraps to 0)
  const ringVerts = ringPts + 1
  const nSt = stations.length
  const pos = []
  const uv = []
  const idx = []

  // Normalized half-section template: [xFrac (0..1), yFrac (0..1), archAffect (0..1)]
  // Smoothly curves under rocker sill -> flared lower door -> rounded shoulder -> domed top deck
  const halfTemplate = []
  for (let i = 0; i <= halfPts; i++) {
    const t = i / halfPts // 0 = bottom center, 0.5 = mid flank, 1 = top center
    let xf, yf, aff
    if (t <= 0.16) {
      // Underbody floor curving smoothly into tucked rocker sill
      const u = t / 0.16
      xf = u * 0.88
      yf = 0.04 * u * u
      aff = smoothstep(0.45, 1.0, u)
    } else if (t <= 0.68) {
      // Sculpted convex body side with crisp character swell near shoulder
      const u = (t - 0.16) / (0.68 - 0.16)
      const bulge = Math.sin(u * Math.PI) * 0.12 + 0.88
      xf = bulge + (u > 0.72 ? -(u - 0.72) * 0.22 : 0)
      yf = 0.04 + u * 0.84
      aff = 1.0 - smoothstep(0.55, 0.92, u)
    } else {
      // Rounded fender-to-hood/trunk shoulder transition up to center crown
      const u = (t - 0.68) / (1.0 - 0.68)
      const ang = u * Math.PI * 0.5
      xf = Math.cos(ang) * 0.92
      yf = 0.88 + Math.sin(ang) * 0.12
      aff = 0.0
    }
    halfTemplate.push([xf, yf, aff])
  }

  // Assemble full CCW ring template (bottom center -> right flank -> top center -> left flank -> bottom center)
  const fullRing = []
  for (let i = 0; i <= halfPts; i++)
    fullRing.push([halfTemplate[i][0], halfTemplate[i][1], halfTemplate[i][2]])
  for (let i = halfPts - 1; i >= 0; i--)
    fullRing.push([-halfTemplate[i][0], halfTemplate[i][1], halfTemplate[i][2]])

  for (let s = 0; s < nSt; s++) {
    const z = stations[s]
    const prof = evalSedanProfile(z)
    const archY = archCutoutY(z)
    const spanY = prof.topY - prof.lowY

    // Close front & rear end caps smoothly at first/last station
    const isEndCap = s === 0 || s === nSt - 1
    const capScale = isEndCap ? 0.04 : 1.0

    for (let k = 0; k < ringVerts; k++) {
      const [xf, yf, aff] = fullRing[k]
      let x = xf * prof.halfW * capScale
      let y = isEndCap ? prof.lowY + spanY * 0.52 : prof.lowY + yf * spanY

      // Carve authentic semicircular wheel arches into the outer lower flanks
      if (!isEndCap && archY > 0 && aff > 0.01 && Math.abs(xf) > 0.62) {
        const targetY = Math.max(y, archY)
        y = y + (targetY - y) * aff
        // Subtle crisp fender lip right along the arch opening
        if (Math.abs(y - archY) < 0.08) {
          x += Math.sign(x) * 0.018 * aff
        }
      }

      pos.push(x, y, z)
      uv.push((z + 2.4) * 0.35, k / ringPts)
    }
  }

  for (let s = 0; s < nSt - 1; s++) {
    const r0 = s * ringVerts
    const r1 = (s + 1) * ringVerts
    for (let k = 0; k < ringPts; k++) {
      const a = r0 + k
      const b = r0 + k + 1
      const c = r1 + k
      const d = r1 + k + 1
      idx.push(a, b, c, b, d, c)
    }
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/**
 * Builds the smooth upper cabin shell (roof + sloped A/B/C pillars + cant rails)
 * with curved transitions matching the lower body beltline.
 */
function buildHeroCabinAndPillars() {
  const geos = []

  // 1. Gently domed roof panel loft (z from -0.84 to +0.46)
  const roofZ = [-0.84, -0.64, -0.4, -0.16, 0.08, 0.3, 0.46]
  const rCols = 14
  const rPos = [],
    rUv = [],
    rIdx = []
  for (let i = 0; i < roofZ.length; i++) {
    const z = roofZ[i]
    const cp = evalCabinProfile(z)
    for (let j = 0; j <= rCols; j++) {
      const u = (j / rCols) * 2 - 1 // -1..+1 across X
      const x = u * cp.hw
      const crown = (1 - u * u) * 0.045
      rPos.push(x, cp.y + crown - 0.02, z)
      rUv.push(u * 0.5 + 0.5, (z + 0.85) / 1.32)
    }
  }
  // Roof underside / thickness skirt along left & right cant rails
  for (let i = 0; i < roofZ.length - 1; i++) {
    const a0 = i * (rCols + 1)
    const a1 = (i + 1) * (rCols + 1)
    for (let j = 0; j < rCols; j++) {
      // +X right, +Z forward: (a0+j, a1+j, a0+j+1) => (0,0,+dz) x (+dx,0,0) = (0,+dz*dx,0) UP!
      rIdx.push(a0 + j, a1 + j, a0 + j + 1, a0 + j + 1, a1 + j, a1 + j + 1)
    }
  }
  const roofG = new THREE.BufferGeometry()
  roofG.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3))
  roofG.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2))
  roofG.setIndex(rIdx)
  roofG.computeVertexNormals()
  geos.push(roofG)

  // Helper: true volumetric 3D tapered strut with orthonormal cross-section frame
  // (works cleanly for both sloped A/C pillars AND horizontal roof cant rails!)
  const addPillar = (p0, p1, w0, d0, w1, d1) => {
    const segs = 5
    const dx = p1[0] - p0[0],
      dy = p1[1] - p0[1],
      dz = p1[2] - p0[2]
    const len = Math.hypot(dx, dy, dz) || 1
    const tx = dx / len,
      ty = dy / len,
      tz = dz / len
    // Build right-handed orthonormal (u, t, v) so BoxGeometry (+X, +Y, +Z) keeps outward normals!
    let ux = 1,
      uy = 0,
      uz = 0
    if (Math.abs(tx) > 0.85) {
      ux = 0
      uy = 1
      uz = 0
    }
    // v = normalize(u_init x t), u = t x v => det(u, t, v) = +1
    let vx = uy * tz - uz * ty,
      vy = uz * tx - ux * tz,
      vz = ux * ty - uy * tx
    const vl = Math.hypot(vx, vy, vz) || 1
    vx /= vl
    vy /= vl
    vz /= vl
    ux = ty * vz - tz * vy
    uy = tz * vx - tx * vz
    uz = tx * vy - ty * vx

    const pts = []
    for (let i = 0; i <= segs; i++) {
      const t = i / segs
      const arc = Math.sin(t * Math.PI) * 0.02
      pts.push([
        p0[0] + dx * t + Math.sign(p0[0]) * arc * 0.35,
        p0[1] + dy * t + arc,
        p0[2] + dz * t,
        w0 + (w1 - w0) * t,
        d0 + (d1 - d0) * t,
      ])
    }
    const g = new THREE.BoxGeometry(1, 1, 1, 1, segs, 1)
    const gp = g.attributes.position
    for (let i = 0; i < gp.count; i++) {
      const lx = gp.getX(i),
        ly = gp.getY(i) + 0.5,
        lz = gp.getZ(i)
      const fi = Math.min(segs, Math.max(0, Math.round(ly * segs)))
      const pt = pts[fi]
      gp.setXYZ(
        i,
        pt[0] + ux * lx * pt[3] + vx * lz * pt[4],
        pt[1] + uy * lx * pt[3] + vy * lz * pt[4],
        pt[2] + uz * lx * pt[3] + vz * lz * pt[4],
      )
    }
    g.computeVertexNormals()
    geos.push(g)
  }

  for (const sx of [-1, 1]) {
    // A-pillar (front windshield frame, sleek rake)
    addPillar([sx * 0.8, 0.93, 1.07], [sx * 0.63, 1.43, 0.45], 0.085, 0.095, 0.075, 0.085)
    // C-pillar (wider rear fastback pillar blending smoothly into rear quarter)
    addPillar([sx * 0.81, 0.97, -1.48], [sx * 0.63, 1.43, -0.82], 0.11, 0.24, 0.09, 0.2)
    // Roof side cant rail joining A-pillar top to C-pillar top
    addPillar([sx * 0.63, 1.43, 0.45], [sx * 0.63, 1.43, -0.82], 0.08, 0.08, 0.08, 0.08)
  }
  // Upper windshield & rear-glass roof header crossbars
  const frontHdr = new THREE.BoxGeometry(1.26, 0.06, 0.1)
  frontHdr.translate(0, 1.435, 0.44)
  geos.push(frontHdr)
  const rearHdr = new THREE.BoxGeometry(1.26, 0.06, 0.11)
  rearHdr.translate(0, 1.435, -0.82)
  geos.push(rearHdr)

  // Sculpted side mirror caps (aerodynamic teardrop shells)
  for (const sx of [-1, 1]) {
    const mir = new THREE.SphereGeometry(0.085, 10, 8)
    mir.scale(1.25, 0.68, 0.85)
    mir.translate(sx * 0.96, 1.04, 0.66)
    geos.push(mir)
  }

  return safeMerge(geos)
}

/** Builds curved, sloped automotive glazing (windshield, rear window, and tumblehome side windows). */
function buildHeroGlazing() {
  const geos = []

  // Helper: curved quad patch with clean UV mapping (0..1)
  const makeCurvedGlass = (zBot, zTop, yBot, yTop, hwBot, hwTop, bulgeZ, flip) => {
    const nx = 10,
      ny = 5
    const pos = [],
      uv = [],
      idx = []
    for (let j = 0; j <= ny; j++) {
      const v = j / ny
      const z = zBot + (zTop - zBot) * v
      const y = yBot + (yTop - yBot) * v + Math.sin(v * Math.PI) * 0.025
      const hw = hwBot + (hwTop - hwBot) * v
      for (let i = 0; i <= nx; i++) {
        const u = i / nx
        const s = u * 2 - 1
        const x = s * hw
        const curveZ = (1 - s * s) * bulgeZ
        pos.push(x, y, z + curveZ)
        uv.push(u, v)
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i
        const b = a + 1
        const c = a + (nx + 1)
        const d = c + 1
        if (!flip) idx.push(a, b, c, b, d, c)
        else idx.push(a, c, b, b, c, d)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }

  // Curved sloped windshield (faces +Z/+Y)
  geos.push(makeCurvedGlass(1.06, 0.45, 0.94, 1.43, 0.77, 0.61, 0.055, false))
  // Curved sloped rear glass (faces -Z/+Y)
  geos.push(makeCurvedGlass(-1.46, -0.82, 0.98, 1.43, 0.77, 0.61, -0.05, true))

  // Sloped (tumblehome) side windows on left & right flanks
  for (const sx of [-1, 1]) {
    const nz = 10,
      ny = 4
    const pos = [],
      uv = [],
      idx = []
    for (let j = 0; j <= ny; j++) {
      const v = j / ny
      const zF = 1.0 - v * 0.56
      const zR = -1.36 + v * 0.56
      const y = 0.95 + v * 0.47
      const xBase = 0.815 - v * 0.195
      for (let i = 0; i <= nz; i++) {
        const u = i / nz
        const z = zR + (zF - zR) * u
        const bulge = Math.sin(u * Math.PI) * 0.024 * Math.sin(v * Math.PI)
        pos.push(sx * (xBase + bulge), y + Math.sin(u * Math.PI) * 0.015 * v, z)
        uv.push(u, v)
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nz; i++) {
        const a = j * (nz + 1) + i
        const b = a + 1
        const c = a + (nz + 1)
        const d = c + 1
        if (sx > 0) idx.push(a, c, b, b, c, d)
        else idx.push(a, b, c, b, d, c)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    geos.push(g)
  }

  return safeMerge(geos)
}

/**
 * Builds thin (3-6cm) conformal snow sheets on roof, hood, and trunk with
 * organic ragged edges (triangles outside ragged contour omitted!) and soft
 * leeward wind-drift lip, rather than thick smooth pillows.
 */
function buildHeroCarSnow() {
  const geos = []

  const makeConformalSheet = ({
    xSpan,
    zMin,
    zMax,
    nx,
    nz,
    baseYFn,
    maxThick,
    windBiasX,
    seed,
    engineMelt = false,
  }) => {
    const r = rng(seed)
    const p1 = r() * 20,
      p2 = r() * 20,
      p3 = r() * 20

    // 2-scale deterministic organic edge & drift noise
    const nEdge = (x, z) =>
      Math.sin(x * 6.5 + z * 4.8 + p1) * 0.45 +
      Math.cos(x * 13.2 - z * 11.4 + p2) * 0.3 +
      Math.sin(x * 23.0 + z * 19.5 + p3) * 0.25

    const topPos = []
    const botPos = []
    const thicks = []

    for (let j = 0; j <= nz; j++) {
      const v = j / nz
      const z = zMin + (zMax - zMin) * v
      for (let i = 0; i <= nx; i++) {
        const u = i / nx
        const s = u * 2 - 1
        const x = s * xSpan
        const baseY = baseYFn(x, z)

        // Radial normalized distance perturbed by ragged noise
        const nzNorm = v * 2 - 1
        const edgeNoise = nEdge(x, z) * 0.22
        const rad = Math.hypot(s * 1.04, nzNorm * 1.02) + edgeNoise

        // Sharp organic falloff at ragged border + subtle wind-drifted lip on one side
        let h = smoothstep(1.06, 0.62, rad) * maxThick
        // Soft leeward snow drift crest along +X / windshield cowl
        const drift =
          (0.72 + 0.48 * Math.max(0, s * windBiasX + 0.25)) * (0.85 + 0.3 * nEdge(x * 0.6, z * 0.6))
        h *= drift
        // Warm running engine partially melts thin center-front of hood snow
        if (engineMelt) {
          const engD = Math.hypot(x * 1.35, (z - 1.66) * 1.55)
          h *= 0.52 + 0.48 * smoothstep(0.18, 0.68, engD + edgeNoise * 0.4)
          // Thicker wind-packed snow lip right at base of windshield cowl
          h +=
            Math.exp(-Math.pow((z - 1.15) / 0.18, 2)) *
            0.022 *
            smoothstep(1.02, 0.65, Math.abs(s) + edgeNoise)
        }

        h = Math.min(0.062, Math.max(0, h)) // strictly thin 3-6cm!
        thicks.push(h)
        topPos.push([x, baseY + h + 0.004, z])
        botPos.push([x, baseY - 0.004, z])
      }
    }

    const pos = [],
      uv = [],
      idx = []
    const stride = nx + 1
    // Push top grid then bottom skirt grid
    for (let k = 0; k < topPos.length; k++) {
      pos.push(topPos[k][0], topPos[k][1], topPos[k][2])
      uv.push(topPos[k][0] * 0.8, topPos[k][2] * 0.8)
    }
    const botOff = topPos.length
    for (let k = 0; k < botPos.length; k++) {
      pos.push(botPos[k][0], botPos[k][1], botPos[k][2])
      uv.push(botPos[k][0] * 0.8, botPos[k][2] * 0.8)
    }

    // Emit only cells where snow exists -> genuinely ragged contour, no rectangular edge!
    const cellOn = new Uint8Array(nx * nz)
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * stride + i
        const b = a + 1
        const c = a + stride
        const d = c + 1
        if (Math.max(thicks[a], thicks[b], thicks[c], thicks[d]) > 0.004) {
          cellOn[j * nx + i] = 1
          // Top surface (+Y normal: (c-a) x (b-a) = (+dz) x (+dx) = +Y!)
          idx.push(a, c, b, b, c, d)
        }
      }
    }

    // Add thin vertical snow lip skirts along ragged perimeter edges for crisp 3D thickness
    const addEdge = (u0, u1) => {
      idx.push(u0, u1, botOff + u0, u1, botOff + u1, botOff + u0)
    }
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        if (!cellOn[j * nx + i]) continue
        const a = j * stride + i,
          b = a + 1,
          c = a + stride,
          d = c + 1
        if (j === 0 || !cellOn[(j - 1) * nx + i]) addEdge(a, b)
        if (j === nz - 1 || !cellOn[(j + 1) * nx + i]) addEdge(d, c)
        if (i === 0 || !cellOn[j * nx + (i - 1)]) addEdge(c, a)
        if (i === nx - 1 || !cellOn[j * nx + (i + 1)]) addEdge(b, d)
      }
    }

    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    geos.push(g)
  }

  // Roof snow sheet (3-5.5cm, ragged edges, slight wind drift)
  makeConformalSheet({
    xSpan: 0.62,
    zMin: -0.82,
    zMax: 0.42,
    nx: 16,
    nz: 16,
    baseYFn: (x, z) => {
      const cp = evalCabinProfile(z)
      const u = Math.min(1, Math.abs(x) / Math.max(cp.hw, 0.1))
      return cp.y + (1 - u * u) * 0.045 - 0.02
    },
    maxThick: 0.052,
    windBiasX: 0.85,
    seed: 501,
  })

  // Hood snow sheet (3-5cm, thinner over warm engine, drifted near cowl)
  makeConformalSheet({
    xSpan: 0.78,
    zMin: 1.08,
    zMax: 2.12,
    nx: 18,
    nz: 14,
    baseYFn: (x, z) => {
      const p = evalSedanProfile(z)
      const u = Math.min(1, Math.abs(x) / Math.max(p.halfW, 0.1))
      return p.beltY + (1 - u * u) * (p.topY - p.beltY)
    },
    maxThick: 0.046,
    windBiasX: 0.75,
    seed: 509,
    engineMelt: true,
  })

  // Trunk deck snow sheet (3.5-5.5cm)
  makeConformalSheet({
    xSpan: 0.76,
    zMin: -2.14,
    zMax: -1.48,
    nx: 14,
    nz: 8,
    baseYFn: (x, z) => {
      const p = evalSedanProfile(z)
      const u = Math.min(1, Math.abs(x) / Math.max(p.halfW, 0.1))
      return p.beltY + (1 - u * u) * (p.topY - p.beltY)
    },
    maxThick: 0.054,
    windBiasX: 0.9,
    seed: 521,
  })

  return safeMerge(geos)
}

/**
 * Exports simplified sculpted loft geometries for parked snow-covered courtyard cars
 * (uses the same sedan profile so parked cars look like real rounded cars, not boxes!).
 */
export function buildParkedCarGeometries() {
  const stations = [
    -2.28, -2.16, -1.9, -1.68, -1.34, -1.0, -0.45, 0.25, 0.96, 1.36, 1.72, 2.02, 2.22, 2.34,
  ]
  const lower = buildLoftedLowerBody(stations, 8)

  // Smooth rounded cabin greenhouse for parked cars
  const cabZ = [-1.48, -1.12, -0.8, -0.18, 0.42, 0.76, 1.08]
  const cCols = 8
  const cPos = [],
    cUv = [],
    cIdx = []
  for (let i = 0; i < cabZ.length; i++) {
    const z = cabZ[i]
    const cp = evalCabinProfile(z)
    for (let j = 0; j <= cCols; j++) {
      const u = j / cCols // 0..1 from left belt to roof to right belt
      const ang = u * Math.PI
      const x = -Math.cos(ang) * (0.82 - Math.sin(ang) * 0.16)
      const y = 0.92 + Math.sin(ang) * (cp.y - 0.9 + 0.04)
      cPos.push(x, y, z)
      cUv.push(u, i / (cabZ.length - 1))
    }
  }
  for (let i = 0; i < cabZ.length - 1; i++) {
    const r0 = i * (cCols + 1),
      r1 = (i + 1) * (cCols + 1)
    for (let j = 0; j < cCols; j++) {
      // -X -> +X, -Z -> +Z => (r0+j, r1+j, r0+j+1) faces UP/OUT!
      cIdx.push(r0 + j, r1 + j, r0 + j + 1, r0 + j + 1, r1 + j, r1 + j + 1)
    }
  }
  const cabG = new THREE.BufferGeometry()
  cabG.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3))
  cabG.setAttribute('uv', new THREE.Float32BufferAttribute(cUv, 2))
  cabG.setIndex(cIdx)
  cabG.computeVertexNormals()

  // Thick rounded winter snow blanket draped smoothly over parked car's roof, windshield, hood & trunk
  const snZ = [-2.12, -1.78, -1.42, -1.08, -0.78, -0.2, 0.42, 0.8, 1.12, 1.56, 1.96, 2.18]
  const sCols = 10
  const sPos = [],
    sUv = [],
    sIdx = []
  for (let i = 0; i < snZ.length; i++) {
    const z = snZ[i]
    const lp = evalSedanProfile(z)
    const inCab = z >= -1.5 && z <= 1.08
    const cp = inCab ? evalCabinProfile(z) : null
    const endFade = Math.sin(((i + 0.15) / (snZ.length - 0.7)) * Math.PI)
    const snowThick = 0.09 + 0.08 * endFade

    for (let j = 0; j <= sCols; j++) {
      const u = (j / sCols) * 2 - 1 // -1..1
      const edge = Math.max(0, 1 - u * u)
      const halfW = inCab ? cp.hw + 0.12 : lp.halfW * 0.86
      const x = u * halfW
      const baseY = inCab
        ? cp.y + (1 - u * u) * 0.04
        : lp.beltY + (1 - u * u) * (lp.topY - lp.beltY)
      // Smooth rounded blanket edges draping gently downward at flanks
      const y = baseY + Math.pow(edge, 0.48) * snowThick - (1 - edge) * 0.06
      sPos.push(x, y, z)
      sUv.push(u * 0.5 + 0.5, i / (snZ.length - 1))
    }
  }
  for (let i = 0; i < snZ.length - 1; i++) {
    const r0 = i * (sCols + 1),
      r1 = (i + 1) * (sCols + 1)
    for (let j = 0; j < sCols; j++) {
      sIdx.push(r0 + j, r1 + j, r0 + j + 1, r0 + j + 1, r1 + j, r1 + j + 1)
    }
  }
  const snowGeo = new THREE.BufferGeometry()
  snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3))
  snowGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2))
  snowGeo.setIndex(sIdx)
  snowGeo.computeVertexNormals()

  return { bodyGeo: lower, cabinGeo: cabG, snowGeo }
}

/**
 * Builds an authentic broken headlight opening:
 * - Deep dark recessed housing cavity (bezel + dark interior wall)
 * - 8 irregular thick triangular glass shards protruding naturally around the rim (NO zig-zag cartoon teeth!)
 */
function buildBrokenHeadlightParts() {
  const r = rng(1389)
  const w = 0.34,
    h = 0.155

  // Deep dark recessed cavity walls (top, bottom, left, right, dark back socket)
  const cavityGeos = []
  const addBar = (bw, bh, bd, x, y, z) => {
    const g = new THREE.BoxGeometry(bw, bh, bd)
    g.translate(x, y, z)
    cavityGeos.push(g)
  }
  addBar(w + 0.03, 0.02, 0.09, 0, h * 0.5, -0.025)
  addBar(w + 0.03, 0.02, 0.09, 0, -h * 0.5, -0.025)
  addBar(0.02, h, 0.09, -w * 0.5, 0, -0.025)
  addBar(0.02, h, 0.09, w * 0.5, 0, -0.025)
  addBar(w - 0.01, h - 0.01, 0.02, 0, 0, -0.068) // deep dark socket backplate

  // 8 irregular triangular glass remnants with real 9mm thickness clinging to rim edges
  const remnantGeos = []
  const specs = [
    // [baseA_x, baseA_y, baseB_x, baseB_y, tip_x, tip_y, tiltX, tiltY]
    [-w * 0.49, h * 0.48, -w * 0.2, h * 0.48, -w * 0.41, h * 0.02, 0.14, 0.1], // big top-left corner tooth
    [-w * 0.49, h * 0.42, -w * 0.49, -h * 0.06, -w * 0.23, h * 0.18, -0.08, 0.18], // left edge shard
    [w * 0.1, h * 0.48, w * 0.49, h * 0.48, w * 0.34, h * 0.12, 0.12, -0.14], // top-right jagged corner
    [w * 0.49, h * 0.4, w * 0.49, -h * 0.18, w * 0.26, h * 0.04, -0.1, -0.16], // right edge remnant
    [-w * 0.48, -h * 0.48, -w * 0.12, -h * 0.48, -w * 0.32, -h * 0.08, -0.16, 0.12], // bottom-left splinter
    [w * 0.02, -h * 0.48, w * 0.4, -h * 0.48, w * 0.22, -h * 0.14, -0.12, -0.08], // bottom-right tooth
    [-w * 0.12, h * 0.48, w * 0.08, h * 0.48, -w * 0.02, h * 0.24, 0.18, 0.04], // upper center tooth
    [w * 0.36, -h * 0.48, w * 0.49, -h * 0.16, w * 0.3, -h * 0.2, -0.1, -0.18], // bottom-right corner chip
  ]
  for (const s of specs) {
    const sh = new THREE.Shape()
    sh.moveTo(s[0], s[1])
    sh.lineTo(s[2], s[3])
    sh.lineTo(s[4] + (r() - 0.5) * 0.014, s[5] + (r() - 0.5) * 0.014)
    sh.closePath()
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.01, bevelEnabled: false })
    g.rotateX(s[6])
    g.rotateY(s[7])
    g.translate(0, 0, 0.016 + (r() - 0.5) * 0.004)
    remnantGeos.push(g)
  }

  return {
    socketGeo: safeMerge(cavityGeos),
    remnantsGeo: safeMerge(remnantGeos),
  }
}

/** Builds thin triangular and quadrilateral physical glass shard plates. */
function makeShardGeos() {
  const tShape = new THREE.Shape()
  tShape.moveTo(-0.52, -0.36)
  tShape.lineTo(0.56, -0.2)
  tShape.lineTo(-0.06, 0.58)
  tShape.closePath()
  const triGeo = new THREE.ExtrudeGeometry(tShape, { depth: 0.12, bevelEnabled: false })
  triGeo.center()

  const qShape = new THREE.Shape()
  qShape.moveTo(-0.48, -0.38)
  qShape.lineTo(0.46, -0.44)
  qShape.lineTo(0.54, 0.32)
  qShape.lineTo(-0.32, 0.48)
  qShape.closePath()
  const quadGeo = new THREE.ExtrudeGeometry(qShape, { depth: 0.12, bevelEnabled: false })
  quadGeo.center()

  return { triGeo, quadGeo }
}

/** Dying filament flicker curve: 4 rapid sputters over 0.35s then completely dark. */
function flickerEnvelope(age) {
  if (age < 0) return 1.0
  if (age >= FLICKER_DURATION) return 0.0
  if (age < 0.045) return 1.38
  if (age < 0.095) return 0.08
  if (age < 0.155) return 0.98
  if (age < 0.215) return 0.04
  if (age < 0.265) return 0.64
  if (age < 0.305) return 0.02
  return 0.38 * (1.0 - (age - 0.305) / 0.045)
}

export function createHeroCar(scene, mats, U, tracker, quality = 'high') {
  const groundY = yardHeight(HERO_CAR_POS.x, HERO_CAR_POS.z)
  const root = new THREE.Group()
  root.position.set(HERO_CAR_POS.x, groundY, HERO_CAR_POS.z)
  root.rotation.y = HERO_CAR_YAW
  root.name = 'heroCar'
  scene.add(root)

  // Chassis group (rocks on impact + idles smoothly while wheels stay planted on road)
  const chassis = new THREE.Group()
  root.add(chassis)

  const cast = quality === 'high'

  // 1. Sculpted lofted sedan body (38 dense stations x 28 cross-section points) + cabin/pillars/mirrors
  const heroStations = [
    -2.28, -2.25, -2.18, -2.06, -1.9, -1.78, -1.72, -1.64, -1.52, -1.34, -1.16, -1.04, -0.96, -0.84,
    -0.58, -0.25, 0.1, 0.45, 0.76, 0.96, 1.04, 1.16, 1.36, 1.56, 1.68, 1.76, 1.86, 1.98, 2.1, 2.2,
    2.27, 2.32, 2.34,
  ]
  const lowerGeo = buildLoftedLowerBody(heroStations, 14) // 28 cross-section points!
  const cabinGeo = buildHeroCabinAndPillars()
  const bodyGeo = tracker.geo(safeMerge([lowerGeo, cabinGeo]))
  const bodyMesh = new THREE.Mesh(bodyGeo, mats.carPaint)
  bodyMesh.castShadow = cast
  bodyMesh.receiveShadow = true
  chassis.add(bodyMesh)

  // 2. Thin (3-6cm) conformal snow sheets with ragged edges & leeward wind drift
  const snowGeo = tracker.geo(buildHeroCarSnow())
  const snowMesh = new THREE.Mesh(snowGeo, mats.snowCap)
  snowMesh.castShadow = false
  snowMesh.receiveShadow = true
  chassis.add(snowMesh)

  // 3. Curved sloped frosted glazing (windshield with wiper arcs, rear glass, side windows)
  const glassMesh = new THREE.Mesh(tracker.geo(buildHeroGlazing()), mats.carGlass)
  glassMesh.castShadow = false
  glassMesh.receiveShadow = true
  chassis.add(glassMesh)

  // 4. Matte black trim: bumper lower valances, side rocker skirts, recessed grille pocket,
  //    B-pillars, window seals, door seams, mirror stalks, curved wipers, wheel-well liners, muffler box
  const trimGeos = []
  const addTrim = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const g = new THREE.BoxGeometry(w, h, d)
    if (rx) g.rotateX(rx)
    if (ry) g.rotateY(ry)
    if (rz) g.rotateZ(rz)
    g.translate(x, y, z)
    trimGeos.push(g)
  }
  // Front recessed radiator grille cavity + lower bumper air dam & fog light pockets
  addTrim(0.84, 0.2, 0.08, 0, 0.62, 2.3)
  addTrim(1.32, 0.12, 0.08, 0, 0.36, 2.3)
  addTrim(1.52, 0.05, 0.18, 0, 0.24, 2.2) // front chin spoiler lip
  // Rear bumper diffuser + muffler silencer box tucked underneath
  addTrim(1.5, 0.13, 0.08, 0, 0.33, -2.25)
  addTrim(0.36, 0.15, 0.44, -0.48, 0.25, -1.96) // muffler box
  // Dark headlight housing bezels framing the reflector sockets (flush proud of nose curve)
  for (const sx of [-0.57, 0.57]) {
    addTrim(0.36, 0.18, 0.07, sx, 0.65, 2.265, 0, sx > 0 ? -0.18 : 0.18, 0)
  }
  // Flanks: side rocker sills, B-pillar glossy trim, crisp door shut lines, handle pockets, wheel well liners
  for (const sx of [-1, 1]) {
    addTrim(0.08, 0.075, 1.88, sx * 0.85, 0.235, 0.01) // side sill / rocker skirt
    addTrim(0.035, 0.47, 0.1, sx * 0.72, 1.19, -0.1, 0, 0, sx * 0.34) // sloped B-pillar
    addTrim(0.015, 0.56, 0.014, sx * 0.9, 0.64, 0.88) // front door front seam
    addTrim(0.015, 0.6, 0.014, sx * 0.905, 0.64, -0.1) // mid door seam
    addTrim(0.015, 0.52, 0.014, sx * 0.9, 0.68, -0.96) // rear door seam
    addTrim(0.03, 0.05, 0.15, sx * 0.885, 0.85, 0.12) // front door handle recess
    addTrim(0.03, 0.05, 0.15, sx * 0.885, 0.85, -0.7) // rear door handle recess
    addTrim(0.14, 0.04, 0.05, sx * 0.85, 1.0, 0.68, 0, 0, sx * 0.25) // mirror stalk
    addTrim(0.24, 0.16, 0.025, sx * 0.76, 0.22, -1.72) // mudflap
    // Deep recessed cylindrical wheel-well inner liners inside carved arches
    for (const wz of [WHEEL_ZF, WHEEL_ZR]) {
      const well = new THREE.CylinderGeometry(0.385, 0.385, 0.34, 16)
      well.rotateZ(Math.PI * 0.5)
      well.translate(sx * 0.68, WHEEL_Y, wz)
      trimGeos.push(well)
    }
  }
  // Windshield wipers resting flush along curved lower windshield (arms + blades)
  addTrim(0.02, 0.02, 0.22, -0.44, 0.98, 1.04, -0.35, 0.42, 0)
  addTrim(0.56, 0.018, 0.022, -0.22, 1.02, 1.04, -0.62, 0.08, 0.06)
  addTrim(0.02, 0.02, 0.22, 0.1, 0.98, 1.05, -0.35, 0.38, 0)
  addTrim(0.54, 0.018, 0.022, 0.32, 1.02, 1.03, -0.62, -0.06, 0.04)
  // Blank license plate mounts
  addTrim(0.54, 0.13, 0.03, 0, 0.42, 2.345)
  addTrim(0.54, 0.13, 0.03, 0, 0.62, -2.275)

  const trimMesh = new THREE.Mesh(tracker.geo(safeMerge(trimGeos)), mats.rubber)
  trimMesh.castShadow = false
  trimMesh.receiveShadow = true
  chassis.add(trimMesh)

  // 5. Chrome accents: unbranded grille surround & slats, sculpted door handles, belt trim, muffler tailpipe
  const chromeGeos = []
  const addChr = (w, h, d, x, y, z, ry = 0) => {
    const g = new THREE.BoxGeometry(w, h, d)
    if (ry) g.rotateY(ry)
    g.translate(x, y, z)
    chromeGeos.push(g)
  }
  // Grille chrome border & 3 crisp horizontal bars (zero badge/logo!)
  addChr(0.86, 0.02, 0.04, 0, 0.72, 2.335)
  addChr(0.82, 0.02, 0.04, 0, 0.52, 2.34)
  addChr(0.022, 0.2, 0.04, -0.42, 0.62, 2.335)
  addChr(0.022, 0.2, 0.04, 0.42, 0.62, 2.335)
  for (const gy of [0.57, 0.62, 0.67]) addChr(0.8, 0.013, 0.03, 0, gy, 2.345)
  // 4 sculpted pull door handles + chrome window sill trim
  for (const sx of [-1, 1]) {
    addChr(0.038, 0.028, 0.145, sx * 0.918, 0.85, 0.12)
    addChr(0.038, 0.028, 0.145, sx * 0.918, 0.85, -0.7)
    addChr(0.018, 0.018, 1.98, sx * 0.825, 0.955, -0.18)
  }
  // Chrome exhaust tailpipe (hollow-looking cylinder + dark tip ring)
  const exh = new THREE.CylinderGeometry(0.044, 0.048, 0.3, 12)
  exh.rotateX(Math.PI * 0.5)
  exh.translate(-0.5, 0.25, -2.26)
  chromeGeos.push(exh)

  const chromeMesh = new THREE.Mesh(tracker.geo(safeMerge(chromeGeos)), mats.chrome)
  chromeMesh.castShadow = false
  chassis.add(chromeMesh)

  // 6. Blank embossed license plates (no text/logo)
  const plateGeos = []
  const fp = new THREE.BoxGeometry(0.5, 0.105, 0.016)
  fp.translate(0, 0.42, 2.362)
  plateGeos.push(fp)
  const rp = new THREE.BoxGeometry(0.5, 0.105, 0.016)
  rp.translate(0, 0.62, -2.292)
  plateGeos.push(rp)
  chassis.add(new THREE.Mesh(tracker.geo(safeMerge(plateGeos)), mats.plateMat))

  // 7. Wheels (planted on root, tucked cleanly inside carved arches): rounded tires + 5-spoke alloys
  const tireGeos = []
  const rimGeos = []
  const wheelCoords = [
    [-0.81, WHEEL_Y, WHEEL_ZF],
    [0.81, WHEEL_Y, WHEEL_ZF],
    [-0.81, WHEEL_Y, WHEEL_ZR],
    [0.81, WHEEL_Y, WHEEL_ZR],
  ]
  const wSegs = quality === 'high' ? 18 : 10
  for (const [wx, wy, wz] of wheelCoords) {
    const dirSign = wx > 0 ? 1 : -1
    const tCyl = new THREE.CylinderGeometry(0.335, 0.335, 0.22, wSegs)
    tCyl.rotateZ(Math.PI * 0.5)
    tCyl.translate(wx, wy, wz)
    tireGeos.push(tCyl)
    if (quality === 'high') {
      const tSh = new THREE.TorusGeometry(0.275, 0.065, 7, 18)
      tSh.rotateY(Math.PI * 0.5)
      tSh.translate(wx + dirSign * 0.055, wy, wz)
      tireGeos.push(tSh)
    }

    // 5-spoke alloy rim + brake disc + center hub
    const rimRing = new THREE.TorusGeometry(0.215, 0.022, 5, wSegs)
    rimRing.rotateY(Math.PI * 0.5)
    rimRing.translate(wx + dirSign * 0.108, wy, wz)
    rimGeos.push(rimRing)

    const hub = new THREE.CylinderGeometry(0.056, 0.056, 0.04, 8)
    hub.rotateZ(Math.PI * 0.5)
    hub.translate(wx + dirSign * 0.102, wy, wz)
    rimGeos.push(hub)

    const disc = new THREE.CylinderGeometry(0.165, 0.165, 0.022, 10)
    disc.rotateZ(Math.PI * 0.5)
    disc.translate(wx + dirSign * 0.04, wy, wz)
    rimGeos.push(disc)

    for (let sp = 0; sp < 5; sp++) {
      const a = (sp / 5) * Math.PI * 2
      const spoke = new THREE.BoxGeometry(0.024, 0.18, 0.034)
      spoke.rotateX(a)
      spoke.translate(wx + dirSign * 0.098, wy + Math.cos(a) * 0.105, wz + Math.sin(a) * 0.105)
      rimGeos.push(spoke)
    }
  }
  const tireMesh = new THREE.Mesh(tracker.geo(safeMerge(tireGeos)), mats.rubber)
  tireMesh.castShadow = cast
  tireMesh.receiveShadow = true
  root.add(tireMesh)
  const rimMesh = new THREE.Mesh(tracker.geo(safeMerge(rimGeos)), mats.chrome)
  root.add(rimMesh)

  // 8. Glowing wrap-around red taillights
  const tailMat = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: 0x6a1010,
      emissive: new THREE.Color(0xff2211),
      emissiveIntensity: 1.8,
      roughness: 0.2,
      metalness: 0.12,
    }),
  )
  const tailGeos = []
  for (const sx of [-0.62, 0.62]) {
    const tl = new THREE.BoxGeometry(0.36, 0.12, 0.07)
    tl.rotateY(sx > 0 ? 0.16 : -0.16)
    tl.translate(sx, 0.72, -2.23)
    tailGeos.push(tl)
  }
  chassis.add(new THREE.Mesh(tracker.geo(safeMerge(tailGeos)), tailMat))

  // 9. Multi-faceted Headlights (index 0: +X side with shadow SpotLight; index 1: -X side)
  const hlLocalPos = [new THREE.Vector3(0.57, 0.65, 2.27), new THREE.Vector3(-0.57, 0.65, 2.27)]

  // Multi-faceted reflector dish (flatShading material makes crisp optical facets!)
  const reflectorGeo = tracker.geo(
    lathe(
      [
        [0.015, -0.095],
        [0.065, -0.082],
        [0.108, -0.045],
        [0.138, 0.002],
        [0.155, 0.025],
      ],
      10,
    ),
  )
  reflectorGeo.rotateX(Math.PI * 0.5)
  reflectorGeo.scale(1.12, 0.56, 1.0)

  // Dark damaged reflector + deep matte-black broken socket + visible dead bulb glass
  const brokenReflectorMat = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: 0x161a20,
      roughness: 0.48,
      metalness: 0.72,
      flatShading: true,
    }),
  )
  const brokenSocketMat = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: 0x05070a,
      roughness: 0.95,
      metalness: 0.04,
    }),
  )
  const deadBulbMat = tracker.mat(
    new THREE.MeshPhysicalMaterial({
      color: 0x6c7684,
      roughness: 0.12,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.6,
    }),
  )
  const bulbCollarGeo = tracker.geo(new THREE.CylinderGeometry(0.03, 0.034, 0.032, 10))
  bulbCollarGeo.rotateX(Math.PI * 0.5)

  // Bulb glass capsule + metallic tip cap
  const bulbGeo = tracker.geo(new THREE.SphereGeometry(0.04, 10, 8))
  bulbGeo.scale(0.85, 0.85, 1.35)

  const intactLensGeo = tracker.geo(new THREE.BoxGeometry(0.34, 0.155, 0.04))
  const { socketGeo, remnantsGeo } = buildBrokenHeadlightParts()
  tracker.geo(socketGeo)
  tracker.geo(remnantsGeo)

  // Soft warm volumetric headlight cone with animated flying snowflakes inside
  const beamLen = 14.0
  const beamConeGeo = tracker.geo(
    new THREE.ConeGeometry(Math.tan(0.22) * beamLen, beamLen, 28, 1, true),
  )
  beamConeGeo.rotateX(-Math.PI * 0.5)
  beamConeGeo.translate(0, 0, beamLen * 0.5)

  const lights = [] // Public contract: [{ position: Vector3, broken: boolean }]
  const hlObjs = []

  for (let i = 0; i < 2; i++) {
    const lp = hlLocalPos[i]
    const sideSign = i === 0 ? 1 : -1
    const hlGrp = new THREE.Group()
    hlGrp.position.copy(lp)
    chassis.add(hlGrp)

    // Visual headlight assembly tilted slightly to follow front corner wrap
    const optGrp = new THREE.Group()
    optGrp.rotation.y = sideSign * -0.14
    hlGrp.add(optGrp)

    // Multi-faceted bright chrome reflector (swapped to dark damaged reflector on break)
    const refl = new THREE.Mesh(reflectorGeo, mats.reflectorChrome)
    refl.position.z = -0.015
    optGrp.add(refl)

    // Glowing headlight bulb (hidden once dark so exposed dead glass lamp reads clearly)
    const bulbMat = tracker.mat(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe0a2') }))
    const bulb = new THREE.Mesh(bulbGeo, bulbMat)
    bulb.position.z = 0.006
    optGrp.add(bulb)

    // Outer ribbed glass lens (hidden when broken)
    const intactLens = new THREE.Mesh(intactLensGeo, mats.lensGlass)
    intactLens.position.z = 0.036
    intactLens.renderOrder = 3
    optGrp.add(intactLens)

    // Broken state: deep pitch-black cavity, visible dead lamp + collar, and 8 jagged rim glass teeth
    const brokenGrp = new THREE.Group()
    brokenGrp.position.z = 0.032
    brokenGrp.add(new THREE.Mesh(socketGeo, brokenSocketMat))
    const deadBulb = new THREE.Mesh(bulbGeo, deadBulbMat)
    deadBulb.position.z = -0.038
    brokenGrp.add(deadBulb)
    const deadCollar = new THREE.Mesh(bulbCollarGeo, mats.chrome)
    deadCollar.position.z = -0.056
    brokenGrp.add(deadCollar)
    brokenGrp.add(new THREE.Mesh(remnantsGeo, mats.shardGlass))
    brokenGrp.visible = false
    optGrp.add(brokenGrp)

    // Two distinct, soft, warm pools on the snowy road (never burned out to white!)
    const spot = new THREE.SpotLight(0xffbf72, 32, 22, 0.21, 0.82, 1.85)
    spot.position.set(0, 0.02, 0.06)
    spot.target.position.set(sideSign * 0.95, -1.35, 9.5)
    if (i === 0 && quality === 'high') {
      spot.castShadow = true
      spot.shadow.mapSize.set(1024, 1024)
      spot.shadow.bias = -0.0004
      spot.shadow.normalBias = 0.035
      spot.shadow.camera.near = 0.5
      spot.shadow.camera.far = 24
    } else {
      spot.castShadow = false
    }
    hlGrp.add(spot, spot.target)

    // Compact warm headlight halo sprite (doesn't wash out neighboring broken headlight)
    const haloMat = tracker.mat(
      new THREE.SpriteMaterial({
        map: mats.textures.haloTex,
        color: new THREE.Color('#ffc476'),
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    )
    const halo = new THREE.Sprite(haloMat)
    halo.position.set(0, 0, 0.14)
    halo.scale.set(1.2, 0.95, 1)
    halo.renderOrder = 8
    hlGrp.add(halo)

    // Volumetric cone with sparkling snow motes flying inside the beam
    const beamMat = tracker.mat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        fog: false,
        uniforms: {
          uColor: { value: new THREE.Color('#ffc87a') },
          uPower: { value: 1.0 },
          uTime: U.uTime,
          uGale: U.uGale,
          uLen: { value: beamLen },
        },
        vertexShader: `
        varying vec3 vN, vV, vW;
        varying float vZ;
        void main() {
          vZ = position.z;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vW = wp.xyz;
          vec4 mv = viewMatrix * wp;
          vV = -mv.xyz;
          vN = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mv;
        }`,
        fragmentShader: `
        uniform vec3 uColor, uGale;
        uniform float uPower, uTime, uLen;
        varying vec3 vN, vV, vW;
        varying float vZ;

        float bHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }

        void main() {
          float k = clamp(vZ / uLen, 0.0, 1.0);
          float edge = pow(max(abs(dot(normalize(vN), normalize(vV))), 1e-4), 1.85);
          // Swirling volumetric snowflake motes caught inside the headlight beam cone
          vec3 adv = vW - uGale * uTime * 0.55;
          vec3 c1 = floor(adv * 2.8);
          vec3 f1 = fract(adv * 2.8) - 0.5;
          float d1 = length(f1 - (vec3(bHash(c1), bHash(c1 + 7.1), bHash(c1 + 19.3)) - 0.5) * 0.55);
          float mote1 = smoothstep(0.22, 0.04, d1) * step(0.55, bHash(c1 + 31.7));

          vec3 c2 = floor((vW - uGale * uTime * 0.35) * 5.2 + 13.0);
          vec3 f2 = fract((vW - uGale * uTime * 0.35) * 5.2 + 13.0) - 0.5;
          float d2 = length(f2 - (vec3(bHash(c2), bHash(c2 + 5.3), bHash(c2 + 11.7)) - 0.5) * 0.5);
          float mote2 = smoothstep(0.18, 0.03, d2) * step(0.62, bHash(c2 + 43.1));

          float snowSpark = (mote1 * 1.4 + mote2 * 0.9) * (1.0 - k * 0.65);
          float baseBeam = pow(max(1.0 - k, 1e-4), 2.15) * smoothstep(0.0, 0.05, k) * edge * 0.040;
          float alpha = (baseBeam + baseBeam * snowSpark * 2.4) * uPower;
          gl_FragColor = vec4(uColor * alpha, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      }),
    )
    const beam = new THREE.Mesh(beamConeGeo, beamMat)
    beam.rotation.x = 0.11
    beam.rotation.y = sideSign * 0.085
    beam.position.z = 0.07
    beam.renderOrder = 7
    hlGrp.add(beam)

    lights.push({ position: new THREE.Vector3(), broken: false })
    hlObjs.push({
      grp: hlGrp,
      refl,
      bulb,
      bulbMat,
      intactLens,
      brokenGrp,
      spot,
      halo,
      haloMat,
      beam,
      beamMat,
      brokenAge: -1,
      power: 1.0,
      sideSign,
    })
  }

  // 10. Car exhaust steam (rising & drifting from rear muffler tailpipe)
  const EXH_PUFFS = 10
  const exhGeo = tracker.geo(new THREE.PlaneGeometry(1, 1))
  const exhAttr = new Float32Array(EXH_PUFFS * 3)
  exhGeo.setAttribute('aEp', new THREE.InstancedBufferAttribute(exhAttr, 3))
  const exhMat = tracker.mat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uMap: { value: mats.textures.puffTex },
        uSunCol: U.uSunColor,
        uNight: U.uNight,
      },
      vertexShader: `
      attribute vec3 aEp;
      varying vec2 vUv;
      varying float vA;
      void main() {
        vUv = uv;
        vA = aEp.x;
        float c = cos(aEp.z), s = sin(aEp.z);
        vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * aEp.y;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 wp = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz + right * p.x + up * p.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
      fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uSunCol;
      uniform float uNight;
      varying vec2 vUv;
      varying float vA;
      void main() {
        float a = texture2D(uMap, vUv).a * vA;
        if (a < 0.006) discard;
        vec3 col = mix(mix(vec3(0.84, 0.88, 0.95), uSunCol, 0.40), vec3(0.42, 0.46, 0.56), uNight * 0.65);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
  const exhMesh = new THREE.InstancedMesh(exhGeo, exhMat, EXH_PUFFS)
  exhMesh.frustumCulled = false
  exhMesh.renderOrder = 6
  tracker.mesh(exhMesh)
  scene.add(exhMesh)

  // 11. Physical glass shards (96 per headlight: 48 tri + 48 quad, glinting on snow!)
  const { triGeo, quadGeo } = makeShardGeos()
  tracker.geo(triGeo)
  tracker.geo(quadGeo)
  const halfShards = SHARDS_PER_LIGHT / 2
  const triMesh = new THREE.InstancedMesh(triGeo, mats.shardGlass, halfShards * 2)
  const quadMesh = new THREE.InstancedMesh(quadGeo, mats.shardGlass, halfShards * 2)
  triMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  quadMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  triMesh.frustumCulled = false
  quadMesh.frustumCulled = false
  triMesh.visible = false
  quadMesh.visible = false
  triMesh.renderOrder = 5
  quadMesh.renderOrder = 5
  tracker.mesh(triMesh)
  tracker.mesh(quadMesh)
  scene.add(triMesh, quadMesh)

  const shards = []
  for (let i = 0; i < SHARDS_PER_LIGHT * 2; i++) {
    shards.push({
      lightIdx: i < SHARDS_PER_LIGHT ? 0 : 1,
      isQuad: i % SHARDS_PER_LIGHT >= halfShards,
      slotIdx: (i < SHARDS_PER_LIGHT ? 0 : halfShards) + (i % halfShards),
      active: false,
      sleeping: false,
      px: 0,
      py: -99,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      wx: 0,
      wy: 0,
      wz: 0,
      sx: 0.03,
      sy: 0.03,
      sz: 0.008,
    })
  }

  // 12. Sparks burst (48 per headlight = 96 total, bright glowing streaks bouncing off bumper & snow)
  const sparkGeo = tracker.geo(new THREE.BoxGeometry(0.016, 0.016, 0.17))
  const sparkMat = tracker.mat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffbe52').multiplyScalar(3.2),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
  )
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARKS_PER_LIGHT * 2)
  sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  sparkMesh.frustumCulled = false
  sparkMesh.visible = false
  sparkMesh.renderOrder = 8
  tracker.mesh(sparkMesh)
  scene.add(sparkMesh)

  const sparks = []
  for (let i = 0; i < SPARKS_PER_LIGHT * 2; i++) {
    sparks.push({
      lightIdx: i < SPARKS_PER_LIGHT ? 0 : 1,
      active: false,
      age: 0,
      life: 0.8,
      px: 0,
      py: -99,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
    })
  }

  // 13. Impact snow cloud puff pool (36 puffs per headlight break!)
  const puffGeo = tracker.geo(new THREE.PlaneGeometry(1, 1))
  const puffAttr = new Float32Array(PUFFS_PER_LIGHT * 2 * 3)
  puffGeo.setAttribute('aBp', new THREE.InstancedBufferAttribute(puffAttr, 3))
  const puffMat = tracker.mat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uMap: { value: mats.textures.puffTex },
        uSunCol: U.uSunColor,
        uNight: U.uNight,
      },
      vertexShader: `
      attribute vec3 aBp;
      varying vec2 vUv;
      varying float vA;
      void main() {
        vUv = uv;
        vA = aBp.x;
        if (vA < 0.004) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        float c = cos(aBp.z), s = sin(aBp.z);
        vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * aBp.y;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 wp = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz + right * p.x + up * p.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
      fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uSunCol;
      uniform float uNight;
      varying vec2 vUv;
      varying float vA;
      void main() {
        float a = min(texture2D(uMap, vUv).a * vA, 0.35);
        if (a < 0.008) discard;
        vec3 col = mix(mix(vec3(0.88, 0.92, 0.98), uSunCol, 0.45), vec3(0.45, 0.50, 0.60), uNight * 0.62);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
  const puffMesh = new THREE.InstancedMesh(puffGeo, puffMat, PUFFS_PER_LIGHT * 2)
  puffMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  puffMesh.frustumCulled = false
  puffMesh.visible = false
  puffMesh.renderOrder = 7
  tracker.mesh(puffMesh)
  scene.add(puffMesh)

  const impactPuffs = []
  for (let i = 0; i < PUFFS_PER_LIGHT * 2; i++) {
    impactPuffs.push({
      active: false,
      age: 0,
      life: 1.2,
      px: 0,
      py: -99,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      s0: 0.14,
      s1: 0.65,
      rot: 0,
      spin: 0,
    })
  }

  // Pre-allocated math scratch objects (zero allocations per frame!)
  const _m = new THREE.Matrix4()
  const _p = new THREE.Vector3()
  const _q = new THREE.Quaternion()
  const _dq = new THREE.Quaternion()
  const _s = new THREE.Vector3()
  const _v = new THREE.Vector3()
  const _fwd = new THREE.Vector3()
  const _fwd0 = new THREE.Vector3()
  const _fwd1 = new THREE.Vector3()
  const _right = new THREE.Vector3()
  const _zAxis = new THREE.Vector3(0, 0, 1)
  const _exhWorld = new THREE.Vector3()
  const _exhDir = new THREE.Vector3()
  const _zeroM = new THREE.Matrix4().makeScale(0, 0, 0)
  const _cBulbOn = new THREE.Color('#ffe8b2')
  const _cBulbOff = new THREE.Color('#1c2026')
  const _cHalo = new THREE.Color('#ffd38a')

  const carCos = Math.cos(HERO_CAR_YAW)
  const carSin = Math.sin(HERO_CAR_YAW)

  let shadowDirty = false
  let lastRootX = root.position.x
  let lastRootY = root.position.y
  let lastRootZ = root.position.z
  let lastRootRot = root.rotation.y
  let lastHl0Pwr = 1.0

  function syncLightWorldPositions() {
    root.updateMatrixWorld(true)
    _fwd0.set(0.085, -0.11, 1).transformDirection(root.matrixWorld).normalize()
    _fwd1.set(-0.085, -0.11, 1).transformDirection(root.matrixWorld).normalize()
    for (let i = 0; i < 2; i++) {
      lights[i].position.copy(hlLocalPos[i]).applyMatrix4(chassis.matrixWorld)
    }
    U.uHeadPos0.value.copy(lights[0].position)
    U.uHeadDir0.value.copy(_fwd0)
    U.uHeadPos1.value.copy(lights[1].position)
    U.uHeadDir1.value.copy(_fwd1)
  }
  syncLightWorldPositions()

  /**
   * Triggers full deterministic headlight shatter:
   * 96 glinting shards, 48 sparks, compact 0.4m snow puff (dissipates in 0.5s),
   * 4-flicker death, dark broken socket + rim shards + visible dead bulb, and chassis rock.
   */
  function breakLight(index) {
    if (index !== 0 && index !== 1) return
    const st = hlObjs[index]
    if (lights[index].broken && st.brokenAge >= 0 && st.brokenAge < REPAIR_START) return

    syncLightWorldPositions()
    lights[index].broken = true
    st.brokenAge = 0
    st.intactLens.visible = false
    st.brokenGrp.visible = true
    st.refl.material = brokenReflectorMat
    shadowDirty = true

    const r = rng(4200 + index * 997)
    const origin = lights[index].position
    _fwd.set(0, 0, 1).transformDirection(root.matrixWorld).normalize()
    _right.set(1, 0, 0).transformDirection(root.matrixWorld).normalize()

    const baseShard = index * SHARDS_PER_LIGHT
    for (let k = 0; k < SHARDS_PER_LIGHT; k++) {
      const sh = shards[baseShard + k]
      sh.active = true
      sh.sleeping = false
      const ox = (r() - 0.5) * 0.28
      const oy = (r() - 0.5) * 0.13
      sh.px = origin.x + _right.x * ox + _fwd.x * 0.05
      sh.py = origin.y + oy
      sh.pz = origin.z + _right.z * ox + _fwd.z * 0.05

      // Diverse trajectories: some bounce onto hood/bumper, most scatter & glint on the snow ahead
      const toHood = k < 18
      const nearFall = k >= 18 && k < 56
      const speedF = toHood ? -0.5 + r() * 1.2 : nearFall ? 1.1 + r() * 2.4 : 2.6 + r() * 4.2
      const spreadX = (r() - 0.5) * 3.4 + ox * 4.2
      const speedY = toHood ? 1.3 + r() * 1.7 : 0.4 + r() * 2.4 + oy * 3.8
      sh.vx = _fwd.x * speedF + _right.x * spreadX
      sh.vy = speedY
      sh.vz = _fwd.z * speedF + _right.z * spreadX

      sh.qx = r() - 0.5
      sh.qy = r() - 0.5
      sh.qz = r() - 0.5
      sh.qw = r()
      const ql = Math.hypot(sh.qx, sh.qy, sh.qz, sh.qw) || 1
      sh.qx /= ql
      sh.qy /= ql
      sh.qz /= ql
      sh.qw /= ql

      sh.wx = (r() - 0.5) * 24
      sh.wy = (r() - 0.5) * 24
      sh.wz = (r() - 0.5) * 24

      // Clearly readable glinting glass plates (2.0cm to 5.4cm)
      sh.sx = 0.022 + r() * 0.036
      sh.sy = 0.018 + r() * 0.032
      sh.sz = 0.008 + r() * 0.006
    }

    const baseSpark = index * SPARKS_PER_LIGHT
    for (let k = 0; k < SPARKS_PER_LIGHT; k++) {
      const sp = sparks[baseSpark + k]
      sp.active = true
      sp.age = 0
      // 0.65..1.18s so bright sparks are still alive & bouncing at t + 0.6s (?break=1)
      sp.life = 0.65 + r() * 0.53
      sp.px = origin.x + _fwd.x * 0.05
      sp.py = origin.y + (r() - 0.5) * 0.06
      sp.pz = origin.z + _fwd.z * 0.05
      const sf = 1.8 + r() * 5.4
      const sx = (r() - 0.5) * 4.4
      const sy = 0.6 + r() * 3.4
      sp.vx = _fwd.x * sf + _right.x * sx
      sp.vy = sy
      sp.vz = _fwd.z * sf + _right.z * sx
    }

    const basePuff = index * PUFFS_PER_LIGHT
    for (let k = 0; k < PUFFS_PER_LIGHT; k++) {
      const pf = impactPuffs[basePuff + k]
      pf.active = true
      pf.age = 0
      // Compact subtle puff (<= 0.4m total, alpha <= 0.35) dissipating within 0.5s
      pf.life = 0.34 + r() * 0.16
      pf.px = origin.x + _fwd.x * (0.04 + r() * 0.08) + _right.x * (r() - 0.5) * 0.14
      pf.py = origin.y + (r() - 0.5) * 0.09
      pf.pz = origin.z + _fwd.z * (0.04 + r() * 0.08) + _right.z * (r() - 0.5) * 0.14
      const sf = 0.15 + r() * 0.45
      const sx = (r() - 0.5) * 0.55
      pf.vx = _fwd.x * sf + _right.x * sx
      pf.vy = 0.08 + r() * 0.38
      pf.vz = _fwd.z * sf + _right.z * sx
      pf.s0 = 0.07 + r() * 0.05
      pf.s1 = 0.22 + r() * 0.14
      pf.rot = r() * 6.28
      pf.spin = (r() - 0.5) * 2.2
    }

    triMesh.visible = true
    quadMesh.visible = true
    sparkMesh.visible = true
    puffMesh.visible = true
  }

  /** Immediately repairs both headlights and clears shattered glass/sparks/snow puffs. */
  function restore() {
    for (let i = 0; i < 2; i++) {
      lights[i].broken = false
      const st = hlObjs[i]
      st.brokenAge = -1
      st.power = 1.0
      st.bulb.visible = true
      st.intactLens.visible = true
      st.brokenGrp.visible = false
      st.refl.material = mats.reflectorChrome
    }
    for (let i = 0; i < shards.length; i++) shards[i].active = false
    for (let i = 0; i < sparks.length; i++) sparks[i].active = false
    for (let i = 0; i < impactPuffs.length; i++) impactPuffs[i].active = false
    triMesh.visible = false
    quadMesh.visible = false
    sparkMesh.visible = false
    puffMesh.visible = false
    shadowDirty = true
  }

  /** Car-local bumper & hood collision bounce for a shard or spark (zero allocations). */
  function collideWithCarBody(obj, bounce, friction) {
    const dx = obj.px - root.position.x
    const dz = obj.pz - root.position.z
    const ly = obj.py - root.position.y
    const lx = dx * carCos - dz * carSin
    const lz = dx * carSin + dz * carCos

    // 1. Front bumper top shelf
    if (Math.abs(lx) < 0.88 && lz > 2.04 && lz < 2.36 && ly < 0.55 && ly > 0.3 && obj.vy < 0) {
      obj.py = root.position.y + 0.555
      obj.vy = -obj.vy * bounce
      obj.vx *= friction
      obj.vz *= friction
      return true
    }
    // 2. Sloped hood surface
    if (Math.abs(lx) < 0.84 && lz > 0.96 && lz < 2.16) {
      const hoodY = 0.98 - (lz - 0.96) * 0.12
      if (ly < hoodY && ly > hoodY - 0.24 && obj.vy < 0) {
        obj.py = root.position.y + hoodY + 0.008
        obj.vy = -obj.vy * bounce
        obj.vx *= friction
        obj.vz *= friction
        return true
      }
    }
    // 3. Front grille/bumper vertical face
    if (Math.abs(lx) < 0.86 && lz > 1.8 && lz < 2.24 && ly > 0.24 && ly < 0.84) {
      const push = 2.26 - lz
      obj.px += carSin * push
      obj.pz += carCos * push
      const vn = obj.vx * carSin + obj.vz * carCos
      if (vn < 0) {
        obj.vx -= carSin * vn * (1 + bounce)
        obj.vz -= carCos * vn * (1 + bounce)
      }
      return true
    }
    return false
  }

  // Hero car world OBB collider for snowball hits
  const carCollider = {
    cx: HERO_CAR_POS.x,
    cy: groundY + 0.78,
    cz: HERO_CAR_POS.z,
    cosY: carCos,
    sinY: carSin,
    hx: 0.94,
    hy: 0.78,
    hz: 2.34,
  }

  function update(t, dt, animT) {
    // 1. Engine idle tremor + damped suspension rock right after a headlight impact!
    const idleAmp = U.uWind.value > 0 || dt > 0 ? 1.0 : 0.0
    let rockPitch = 0
    let rockRoll = 0
    let rockHeave = 0
    for (let i = 0; i < 2; i++) {
      const age = hlObjs[i].brokenAge
      if (age >= 0 && age < 1.8) {
        const env = Math.exp(-age * 3.8)
        const osc = Math.sin(age * 15.5)
        // Push nose slightly back/down on hit then rock smoothly on springs
        rockPitch -= env * osc * 0.016
        rockRoll += hlObjs[i].sideSign * env * osc * 0.022
        rockHeave -= env * Math.abs(osc) * 0.012
      }
    }
    chassis.position.y =
      (Math.sin(t * 170.0) * 0.0016 + Math.sin(t * 89.0) * 0.0009) * idleAmp + rockHeave
    chassis.rotation.x = rockPitch
    chassis.rotation.z = Math.sin(t * 135.0) * 0.001 * idleAmp + rockRoll
    syncLightWorldPositions()

    // Flag shadow map update only for real car movement or impact suspension rock (never 1.6mm idle tremor!)
    if (
      Math.abs(root.position.x - lastRootX) +
        Math.abs(root.position.y - lastRootY) +
        Math.abs(root.position.z - lastRootZ) +
        Math.abs(root.rotation.y - lastRootRot) >
        0.005 ||
      Math.abs(rockPitch) + Math.abs(rockRoll) > 0.0025
    ) {
      shadowDirty = true
      lastRootX = root.position.x
      lastRootY = root.position.y
      lastRootZ = root.position.z
      lastRootRot = root.rotation.y
    }

    // 2. Mood brightness boost (soft warm twin headlight pools without white burnout)
    const moodGain = 0.25 * U.uDay.value + 0.85 * U.uGolden.value + 1.35 * U.uNight.value
    tailMat.emissiveIntensity = 0.65 * U.uDay.value + 1.9 * U.uGolden.value + 2.7 * U.uNight.value

    // 3. Headlight flicker / dark / 14s auto-repair state machines
    let anyShardVisible = false
    let anySparkVisible = false
    let anyPuffVisible = false

    for (let i = 0; i < 2; i++) {
      const st = hlObjs[i]
      if (st.brokenAge >= 0) {
        st.brokenAge += dt
        const age = st.brokenAge
        if (age < REPAIR_START) {
          st.power = flickerEnvelope(age)
          anyShardVisible = true
        } else if (age < REPAIR_END) {
          const repairT = (age - REPAIR_START) / (REPAIR_END - REPAIR_START)
          anyShardVisible = repairT < 0.75
          if (repairT > 0.35 && st.brokenGrp.visible) {
            st.brokenGrp.visible = false
            st.intactLens.visible = true
            st.refl.material = mats.reflectorChrome
          }
          const ramp = Math.max(0, (repairT - 0.25) / 0.75)
          st.power = ramp * ramp * (3 - 2 * ramp)
        } else {
          st.brokenAge = -1
          st.power = 1.0
          lights[i].broken = false
          st.intactLens.visible = true
          st.brokenGrp.visible = false
          st.refl.material = mats.reflectorChrome
          const baseS = i * SHARDS_PER_LIGHT
          for (let k = 0; k < SHARDS_PER_LIGHT; k++) shards[baseS + k].active = false
        }
      } else {
        st.power = 1.0
      }

      const pwr = st.power
      const eff = pwr * moodGain
      st.spot.intensity = 32.0 * eff
      // Show glowing filament bulb when lit; hide when dead so glossy dead glass bulb inside socket reads cleanly
      st.bulb.visible = !st.brokenGrp.visible || pwr > 0.04
      st.bulbMat.color.copy(_cBulbOff).lerp(_cBulbOn, Math.min(1, pwr * 1.15))
      if (pwr > 0.08) st.bulbMat.color.multiplyScalar(1.0 + pwr * 1.35)
      st.halo.visible = eff > 0.015
      st.haloMat.color.copy(_cHalo).multiplyScalar(0.58 * eff)
      st.halo.scale.set(0.85 + 0.45 * eff, 0.65 + 0.35 * eff, 1)
      st.beam.visible = eff > 0.015
      st.beamMat.uniforms.uPower.value = eff

      if (i === 0) {
        U.uHeadInt0.value = eff
        if (Math.abs(pwr - lastHl0Pwr) > 0.02) {
          shadowDirty = true
          lastHl0Pwr = pwr
        }
      } else {
        U.uHeadInt1.value = eff
      }
    }

    // 4. Step glass shards physics
    if (anyShardVisible) {
      const subSteps = dt > 0.022 ? 2 : 1
      const subDt = dt / subSteps

      for (let i = 0; i < shards.length; i++) {
        const sh = shards[i]
        const st = hlObjs[sh.lightIdx]
        if (!sh.active) {
          if (sh.isQuad) quadMesh.setMatrixAt(sh.slotIdx, _zeroM)
          else triMesh.setMatrixAt(sh.slotIdx, _zeroM)
          continue
        }

        if (!sh.sleeping && subDt > 0) {
          for (let step = 0; step < subSteps; step++) {
            sh.vy -= 9.81 * subDt
            const drag = 1 - 0.16 * subDt
            sh.vx *= drag
            sh.vz *= drag
            sh.px += sh.vx * subDt
            sh.py += sh.vy * subDt
            sh.pz += sh.vz * subDt

            const angSpeed = Math.hypot(sh.wx, sh.wy, sh.wz)
            if (angSpeed > 1e-4) {
              _v.set(sh.wx / angSpeed, sh.wy / angSpeed, sh.wz / angSpeed)
              _dq.setFromAxisAngle(_v, angSpeed * subDt)
              _q.set(sh.qx, sh.qy, sh.qz, sh.qw).premultiply(_dq).normalize()
              sh.qx = _q.x
              sh.qy = _q.y
              sh.qz = _q.z
              sh.qw = _q.w
            }

            if (collideWithCarBody(sh, 0.44, 0.62)) {
              sh.wx *= 0.7
              sh.wy *= 0.7
              sh.wz *= 0.7
            }

            const gy = yardHeight(sh.px, sh.pz) + 0.016
            if (sh.py <= gy) {
              sh.py = gy
              sh.vy = -sh.vy * 0.26
              sh.vx *= 0.48
              sh.vz *= 0.48
              sh.wx *= 0.4
              sh.wy *= 0.4
              sh.wz *= 0.4
              if (Math.abs(sh.vy) < 0.18 && Math.hypot(sh.vx, sh.vz) < 0.15) {
                sh.sleeping = true
                sh.vx = sh.vy = sh.vz = 0
                break
              }
            }
          }
        }

        let melt = 1.0
        if (st.brokenAge >= REPAIR_START) {
          melt = Math.max(0, 1.0 - (st.brokenAge - REPAIR_START) / 1.35)
        }
        _p.set(sh.px, sh.py, sh.pz)
        _q.set(sh.qx, sh.qy, sh.qz, sh.qw)
        _s.set(sh.sx * melt, sh.sy * melt, sh.sz * melt)
        _m.compose(_p, _q, _s)
        if (sh.isQuad) quadMesh.setMatrixAt(sh.slotIdx, _m)
        else triMesh.setMatrixAt(sh.slotIdx, _m)
      }
      triMesh.visible = true
      quadMesh.visible = true
      triMesh.instanceMatrix.needsUpdate = true
      quadMesh.instanceMatrix.needsUpdate = true
    } else {
      triMesh.visible = false
      quadMesh.visible = false
    }

    // 5. Step sparks physics
    for (let i = 0; i < sparks.length; i++) {
      const sp = sparks[i]
      if (!sp.active) {
        sparkMesh.setMatrixAt(i, _zeroM)
        continue
      }
      sp.age += dt
      if (sp.age >= sp.life) {
        sp.active = false
        sparkMesh.setMatrixAt(i, _zeroM)
        continue
      }
      anySparkVisible = true
      if (dt > 0) {
        sp.vy -= 9.81 * dt
        sp.vx *= 1 - 0.78 * dt
        sp.vz *= 1 - 0.78 * dt
        sp.px += sp.vx * dt
        sp.py += sp.vy * dt
        sp.pz += sp.vz * dt
        collideWithCarBody(sp, 0.54, 0.72)
        const gy = yardHeight(sp.px, sp.pz) + 0.018
        if (sp.py <= gy) {
          sp.py = gy
          sp.vy = -sp.vy * 0.36
          sp.vx *= 0.56
          sp.vz *= 0.56
        }
      }
      const fade = 1.0 - sp.age / sp.life
      const spd = Math.hypot(sp.vx, sp.vy, sp.vz)
      _p.set(sp.px, sp.py, sp.pz)
      if (spd > 0.05) {
        _v.set(sp.vx / spd, sp.vy / spd, sp.vz / spd)
        _q.setFromUnitVectors(_zAxis, _v)
      } else {
        _q.identity()
      }
      const stretch = Math.min(2.6, 0.45 + spd * 0.32) * fade
      _s.set(fade * 1.2, fade * 1.2, stretch)
      _m.compose(_p, _q, _s)
      sparkMesh.setMatrixAt(i, _m)
    }
    sparkMesh.visible = anySparkVisible
    if (anySparkVisible) sparkMesh.instanceMatrix.needsUpdate = true

    // 6. Step snow-cloud impact puffs from headlight break
    const pfArr = puffMesh.geometry.attributes.aBp.array
    const wX = U.uGale.value.x * 0.18 * (U.uWind.value > 0 ? 1 : 0)
    const wZ = U.uGale.value.z * 0.18 * (U.uWind.value > 0 ? 1 : 0)
    for (let i = 0; i < impactPuffs.length; i++) {
      const pf = impactPuffs[i]
      if (!pf.active) {
        pfArr[i * 3] = 0
        continue
      }
      if (dt > 0) {
        pf.age += dt
        if (pf.age >= pf.life) {
          pf.active = false
          pfArr[i * 3] = 0
          continue
        }
        const drag = Math.exp(-2.1 * dt)
        pf.vx = (pf.vx - wX) * drag + wX
        pf.vz = (pf.vz - wZ) * drag + wZ
        pf.vy = (pf.vy - 1.45 * dt) * drag
        pf.px += pf.vx * dt
        pf.py += pf.vy * dt
        pf.pz += pf.vz * dt
        pf.rot += pf.spin * dt
      }
      anyPuffVisible = true
      const f = pf.age / pf.life
      _p.set(pf.px, pf.py, pf.pz)
      _q.identity()
      _s.set(1, 1, 1)
      _m.compose(_p, _q, _s)
      puffMesh.setMatrixAt(i, _m)
      pfArr[i * 3] = Math.sin(Math.min(1, f * 3.5) * Math.PI * 0.5) * (1 - f) * (1 - f) * 0.26
      pfArr[i * 3 + 1] = pf.s0 + (pf.s1 - pf.s0) * Math.sqrt(f)
      pfArr[i * 3 + 2] = pf.rot
    }
    puffMesh.visible = anyPuffVisible
    if (anyPuffVisible) {
      puffMesh.instanceMatrix.needsUpdate = true
      puffMesh.geometry.attributes.aBp.needsUpdate = true
    }

    // 7. Exhaust steam puffs drifting from rear muffler tailpipe
    _exhWorld.set(-0.5, 0.25, -2.42).applyMatrix4(chassis.matrixWorld)
    _exhDir.set(0, 0, -1).transformDirection(root.matrixWorld)
    const eArr = exhMesh.geometry.attributes.aEp.array
    const windX = U.uGale.value.x * 0.35 * (U.uWind.value > 0 ? 1 : 0)
    const windZ = U.uGale.value.z * 0.35 * (U.uWind.value > 0 ? 1 : 0)
    for (let i = 0; i < EXH_PUFFS; i++) {
      const age = (i / EXH_PUFFS + animT * 0.72) % 1
      const push = age * 1.15
      _p.set(
        _exhWorld.x +
          _exhDir.x * push +
          windX * age * age +
          Math.sin(animT * 3.1 + i * 2.1) * 0.08 * age,
        _exhWorld.y + age * 1.25 + age * age * 0.35,
        _exhWorld.z + _exhDir.z * push + windZ * age * age,
      )
      _q.identity()
      _s.set(1, 1, 1)
      _m.compose(_p, _q, _s)
      exhMesh.setMatrixAt(i, _m)
      eArr[i * 3] = Math.sin(age * Math.PI) * (1 - age * 0.35) * 0.44
      eArr[i * 3 + 1] = 0.2 + age * 0.92
      eArr[i * 3 + 2] = i * 1.7 + animT * 0.6
    }
    exhMesh.instanceMatrix.needsUpdate = true
    exhMesh.geometry.attributes.aEp.needsUpdate = true
  }

  function consumeShadowDirty() {
    const d = shadowDirty
    shadowDirty = false
    return d
  }

  return {
    root,
    lights,
    carCollider,
    breakLight,
    restore,
    update,
    consumeShadowDirty,
    /** What is not in the scene until a light breaks: its shader is compiled beforehand too. */
    spare: new THREE.Mesh(hlObjs[0].refl.geometry, brokenReflectorMat),
    instanceCount: SHARDS_PER_LIGHT * 2 + SPARKS_PER_LIGHT * 2 + PUFFS_PER_LIGHT * 2 + EXH_PUFFS,
  }
}
