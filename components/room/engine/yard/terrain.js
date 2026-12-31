// Adaptive-density displaced winter snow terrain with compacted snowy driveway,
// two tire ruts, ice patches, lumpy plowed snowbanks with scattered snow clods,
// and a continuous low grey concrete curb mostly buried under snowdrifts.
import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  BASE_Y,
  Kit,
  drivewayZ,
  evalYardSurface,
  fbm,
  noise2,
  placeEuler,
  rng,
  safeMerge,
  tintGeo,
  yardHeight,
} from './utils.js'

/** Smooth non-linear grid warp concentrating vertices inside the visible courtyard. */
function mapGridX(u) {
  return u * 52 + u * u * u * 113
}

function mapGridZ(v) {
  if (v >= 0) return -26 + v * 40
  const t = -v
  return -26 - t * 48 - t * t * t * 192
}

/**
 * Builds a continuous low bevelled curb ribbon following a 2D curve zFn(x),
 * mostly buried beneath the plowed snowbanks so only occasional grey concrete
 * stretches emerge naturally above the snow.
 */
function buildContinuousCurbStrip(xStart, xEnd, step, zFn, coverNoise, sideSign) {
  const xs = []
  for (let x = xStart; x <= xEnd + 1e-4; x += step) xs.push(Math.min(x, xEnd))
  const n = xs.length
  if (n < 2) return null

  // Cross-section profile: [localAcross, localY] (width 0.16m, height 0.20m with chamfered top)
  const prof = [
    [-0.085, -0.14],
    [-0.08, 0.03],
    [-0.055, 0.065],
    [0.055, 0.065],
    [0.08, 0.03],
    [0.085, -0.14],
  ]
  const pn = prof.length
  const positions = new Float32Array(n * pn * 3)
  const uvs = new Float32Array(n * pn * 2)
  const indices = []

  for (let i = 0; i < n; i++) {
    const x = xs[i]
    const z = zFn(x)
    const zNext = zFn(x + 0.4)
    const zPrev = zFn(x - 0.4)
    const dzdx = (zNext - zPrev) / 0.8
    const invLen = 1 / Math.hypot(1, dzdx)
    // Outward normal in XZ perpendicular to curve tangent
    const nx = -dzdx * invLen * sideSign
    const nz = invLen * sideSign

    // Reference ground height at curb line vs cleared driveway edge:
    // Keep curb mostly below snowbank height, emerging only in patchy grey stretches (~22% exposed)
    const snowH = yardHeight(x, z)
    const expose = fbm(coverNoise, x * 0.14 + sideSign * 5.2, z * 0.14, 3)
    // When expose > 0.58 the curb top peeks 3..7cm above the snow; otherwise buried under snow
    const peek = expose > 0.56 ? (expose - 0.56) * 0.3 : -0.07 - (0.56 - expose) * 0.14
    const topY = Math.min(snowH + peek, BASE_Y + 0.2)

    for (let k = 0; k < pn; k++) {
      const vi = i * pn + k
      const off = prof[k][0]
      const py = topY + prof[k][1]
      positions[vi * 3] = x + nx * off
      positions[vi * 3 + 1] = py
      positions[vi * 3 + 2] = z + nz * off
      uvs[vi * 2] = x * 0.28
      uvs[vi * 2 + 1] = k / (pn - 1)
    }
  }

  for (let i = 0; i < n - 1; i++) {
    const r0 = i * pn
    const r1 = (i + 1) * pn
    for (let k = 0; k < pn - 1; k++) {
      const a = r0 + k,
        b = r0 + k + 1,
        c = r1 + k,
        d = r1 + k + 1
      if (sideSign < 0) {
        indices.push(a, c, b, b, c, d)
      } else {
        indices.push(a, b, c, b, d, c)
      }
    }
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  tintGeo(g, 0xc8ced6)
  return g
}

/**
 * Builds a smooth, rounded organic snow clod from a subdivided icosahedron (detail 2),
 * welded with mergeVertices before continuous 3D noise deformation and smooth vertex normals.
 * Normalized to ~1.0 unit radius so instance scales map cleanly to 5-25cm diameters.
 */
function makeSnowClodGeo(seed = 433, detail = 2) {
  const r = rng(seed)
  const p1 = r() * 20,
    p2 = r() * 20,
    p3 = r() * 20,
    p4 = r() * 20
  let raw = new THREE.IcosahedronGeometry(1.0, detail)
  // Delete attributes before mergeVertices so identical corner positions weld cleanly
  raw.deleteAttribute('normal')
  raw.deleteAttribute('uv')
  const g = mergeVertices(raw, 1e-4)
  raw.dispose()

  const pos = g.attributes.position
  const uvs = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i)
    const ny = pos.getY(i)
    const nz = pos.getZ(i)
    // Smooth low-frequency 3D spatial lobes -> pillowy rounded snow lump (zero sharp shards!)
    const n1 = Math.sin(nx * 2.1 + p1) * Math.cos(ny * 2.3 + p2) * 0.5
    const n2 = Math.sin(nz * 2.6 + nx * 1.8 + p3) * 0.34
    const n3 = Math.cos(ny * 3.1 - nz * 2.2 + p4) * 0.16
    const rad = 1.0 + 0.18 * (n1 + n2 + n3)
    // Slightly squashed vertically so it sits naturally half-buried in plowed drifts
    pos.setXYZ(i, nx * rad * 1.12, ny * rad * 0.76, nz * rad * 1.04)
    uvs[i * 2] = nx * 0.5 + 0.5
    uvs[i * 2 + 1] = nz * 0.5 + 0.5
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

export function createTerrain(scene, mats, tracker, quality = 'high') {
  const segsX = quality === 'high' ? 156 : 64
  const segsZ = quality === 'high' ? 156 : 64

  const geo = tracker.geo(new THREE.PlaneGeometry(2, 2, segsX, segsZ))
  const pos = geo.attributes.position
  const uv = geo.attributes.uv
  const count = pos.count
  const colors = new Float32Array(count * 3)
  const surfAttr = new Float32Array(count * 4) // x: road, y: rut, z: path, w: ice

  // Clean winter palette: fresh white snow, compacted lighter snowy road, icy tire ruts
  const cSnow = new THREE.Color('#f4f7fc')
  const cCrest = new THREE.Color('#fbfdff')
  const cHollow = new THREE.Color('#dde6f5')
  const cPath = new THREE.Color('#d2dce9')
  const cRoad = new THREE.Color('#bcc5d3') // compacted winter snow (not black asphalt!)
  const cRut = new THREE.Color('#8e9aad') // packed & partially glazed wheel tracks
  const cTmp = new THREE.Color()

  for (let i = 0; i < count; i++) {
    const gx = pos.getX(i)
    const gy = pos.getY(i)
    const wx = mapGridX(gx)
    const wz = mapGridZ(-gy)
    const s = evalYardSurface(wx, wz)

    pos.setXYZ(i, wx, s.y, wz)
    uv.setXY(i, wx * 0.14, wz * 0.14)

    surfAttr[i * 4] = s.road
    surfAttr[i * 4 + 1] = s.rut
    surfAttr[i * 4 + 2] = s.path
    surfAttr[i * 4 + 3] = s.ice

    const relH = s.y - BASE_Y
    cTmp.copy(cSnow)
    if (relH < 0.08) {
      cTmp.lerp(cHollow, Math.min(1, (0.08 - relH) * 2.2))
    } else if (s.drift > 0.05) {
      cTmp.lerp(cCrest, Math.min(0.85, s.drift * 0.8))
    }
    if (s.path > 0.01) {
      cTmp.lerp(cPath, s.path * 0.72)
    }
    if (s.road > 0.01) {
      cTmp.lerp(cRoad, s.road * 0.88)
    }
    if (s.rut > 0.01) {
      cTmp.lerp(cRut, s.rut * 0.76)
    }
    colors[i * 3] = cTmp.r
    colors[i * 3 + 1] = cTmp.g
    colors[i * 3 + 2] = cTmp.b
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.setAttribute('aSurf', new THREE.BufferAttribute(surfAttr, 4))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()

  const terrainMesh = new THREE.Mesh(geo, mats.snowTerrain)
  terrainMesh.receiveShadow = true
  terrainMesh.castShadow = false
  terrainMesh.name = 'yardTerrain'
  scene.add(terrainMesh)

  // ---- Continuous low grey concrete curb mostly buried under plowed snowbanks ----
  const coverNoise = noise2(419)
  const curbGeos = []
  for (const side of [-1, 1]) {
    const offset = side * 3.06
    const zFn = (x) => drivewayZ(x) + offset
    // Split cleanly around the main footpath crossing at x = -5.1
    curbGeos.push(buildContinuousCurbStrip(-40, -6.5, 0.75, zFn, coverNoise, side))
    curbGeos.push(buildContinuousCurbStrip(-3.7, 40, 0.75, zFn, coverNoise, side))
  }
  // Low buried edging curb along foreground sidewalk (z ≈ -13.4)
  const swFn = (x) => -13.4 + 0.45 * Math.sin(x * 0.075)
  curbGeos.push(buildContinuousCurbStrip(-32, -5.0, 0.9, swFn, coverNoise, 1))
  curbGeos.push(buildContinuousCurbStrip(-2.0, 32, 0.9, swFn, coverNoise, 1))

  const curbMerged = tracker.geo(safeMerge(curbGeos))
  const curbMesh = new THREE.Mesh(curbMerged, mats.curbConcrete)
  curbMesh.castShadow = false
  curbMesh.receiveShadow = true
  curbMesh.name = 'yardCurb'
  scene.add(curbMesh)

  // ---- Instanced rounded snow clods (5-25cm, half-buried) & nearby piles of small crumbs ----
  const clodKit = new Kit(tracker)
  const clodGeoA = makeSnowClodGeo(433, 2)
  const clodGeoB = makeSnowClodGeo(617, quality === 'high' ? 2 : 1)
  clodKit.def('snowClodA', clodGeoA, mats.snowCap, { cast: false, receive: true })
  clodKit.def('snowClodB', clodGeoB, mats.snowCap, { cast: false, receive: true })

  const r = rng(457)
  const clusterCount = quality === 'high' ? 26 : 9
  const scatterCount = quality === 'high' ? 32 : 12

  // 1. Focal piles along both plowed road banks: 1-2 medium clods (14-25cm) + mound of 3-5 small crumbs (5-11cm)
  for (let c = 0; c < clusterCount; c++) {
    const side = c % 2 === 0 ? 1 : -1
    // Concentrate nicely in the visible foreground/car corridor [-18, +18] with outer banks to +-26
    const cx = c < clusterCount * 0.75 ? -17.5 + r() * 35.0 : -26.0 + r() * 52.0
    if (Math.abs(cx + 5.1) < 1.35) continue
    const distFromRoad = 3.1 + r() * 1.95
    const cz = drivewayZ(cx) + side * distFromRoad
    const baseY = yardHeight(cx, cz)

    // Primary rounded snow clod (diameter 14-25cm -> radius 0.070..0.125m), half-buried in drift
    const mainR = 0.07 + r() * 0.055
    clodKit.add(
      'snowClodA',
      placeEuler(
        cx,
        baseY - mainR * 0.14,
        cz,
        (r() - 0.5) * 0.35,
        r() * Math.PI * 2,
        (r() - 0.5) * 0.35,
        mainR * (0.9 + r() * 0.25),
        mainR * (0.85 + r() * 0.25),
        mainR * (0.9 + r() * 0.25),
      ),
    )

    // Nearby little mound of smaller rounded snow crumbs (diameter 5-12cm -> radius 0.025..0.060m)
    const pileN = quality === 'high' ? 3 + Math.floor(r() * 3) : 3
    const pileOffX = (r() - 0.5) * 0.55
    const pileOffZ = (r() - 0.5) * 0.45
    for (let k = 0; k < pileN; k++) {
      const ang = r() * Math.PI * 2
      const radSpread = 0.08 + r() * 0.34
      const px = cx + pileOffX + Math.cos(ang) * radSpread
      const pz = cz + pileOffZ + Math.sin(ang) * radSpread
      const sr = 0.025 + r() * 0.036 // 5-12cm diameter
      const py = yardHeight(px, pz) - sr * 0.12
      clodKit.add(
        'snowClodB',
        placeEuler(
          px,
          py,
          pz,
          (r() - 0.5) * 0.45,
          r() * Math.PI * 2,
          (r() - 0.5) * 0.45,
          sr * (0.88 + r() * 0.28),
          sr * (0.82 + r() * 0.26),
          sr * (0.88 + r() * 0.28),
        ),
      )
    }
  }

  // 2. Scattered individual rounded snow clods (8-22cm) along banks
  for (let i = 0; i < scatterCount; i++) {
    const side = i % 2 === 0 ? 1 : -1
    const x = -28 + r() * 56
    if (Math.abs(x + 5.1) < 1.35) continue
    const z = drivewayZ(x) + side * (3.05 + r() * 2.15)
    const rad = 0.04 + r() * 0.072 // 8-22cm diameter
    const y = yardHeight(x, z) - rad * 0.14
    clodKit.add(
      i % 2 === 0 ? 'snowClodA' : 'snowClodB',
      placeEuler(
        x,
        y,
        z,
        (r() - 0.5) * 0.38,
        r() * Math.PI * 2,
        (r() - 0.5) * 0.38,
        rad * (0.9 + r() * 0.25),
        rad * (0.85 + r() * 0.22),
        rad * (0.9 + r() * 0.25),
      ),
    )
  }
  const clodGroup = new THREE.Group()
  clodKit.build(clodGroup)
  scene.add(clodGroup)

  return { terrainMesh, curbMesh, curbCount: clodKit.totalCount() }
}
