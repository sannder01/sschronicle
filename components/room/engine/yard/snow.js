// Dual-depth falling snowflakes (6000 high / 2200 low -> 1500+ visible in frame,
// varied sizes & depths, large soft bokeh flakes near lens, wind-driven swirling &
// individual flake spin, strictly clipped outside room z > -4.4, brightly lit inside
// headlight cones & streetlamps), snowball ballistics with powder trails, collisions,
// impact bursts, 60s splats, and periodic tree snow shedding.
import * as THREE from 'three'
import { rng, yardHeight } from './utils.js'

const MAX_BALLS = 12
const MAX_POWDER = 540
const MAX_SPLATS = 24
const SPLAT_LIFETIME = 60.0
const BALL_SPEED = 17.0

/** Creates instanced dual-depth spinning snowfall clipped cleanly outside the room (z <= -4.4). */
function createSnowfall(scene, U, tracker, quality = 'high') {
  const count = quality === 'high' ? 6000 : 2200
  const r = rng(773)

  const q = new THREE.PlaneGeometry(1, 1)
  const g = tracker.geo(new THREE.InstancedBufferGeometry())
  g.index = q.index
  g.setAttribute('position', q.attributes.position)
  g.setAttribute('uv', q.attributes.uv)
  q.dispose()

  const seeds = new Float32Array(count * 4)
  for (let i = 0; i < count * 4; i++) seeds[i] = r()
  g.setAttribute('aS', new THREE.InstancedBufferAttribute(seeds, 4))
  g.instanceCount = count

  const mat = tracker.mat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: U.uTime,
        uGale: U.uGale,
        uSunDir: U.uSunDir,
        uSunCol: U.uSunColor,
        uDay: U.uDay,
        uGolden: U.uGolden,
        uNight: U.uNight,
        uHeadPos0: U.uHeadPos0,
        uHeadDir0: U.uHeadDir0,
        uHeadInt0: U.uHeadInt0,
        uHeadPos1: U.uHeadPos1,
        uHeadDir1: U.uHeadDir1,
        uHeadInt1: U.uHeadInt1,
        uLampPos: U.uLampPos,
        uLampInt: U.uLampInt,
      },
      vertexShader: `
      attribute vec4 aS;
      uniform float uTime, uDay, uGolden, uNight, uHeadInt0, uHeadInt1, uLampInt;
      uniform vec3 uGale, uSunDir, uSunCol, uHeadPos0, uHeadDir0, uHeadPos1, uHeadDir1;
      uniform vec3 uLampPos[4];
      varying vec2 vUv;
      varying float vAlpha, vSoft, vShape;
      varying vec3 vColor;

      vec3 headBoost(vec3 wp, vec3 hPos, vec3 hDir, float hInt) {
        if (hInt < 0.01) return vec3(0.0);
        vec3 d = wp - hPos;
        float dist = length(d);
        if (dist > 28.0 || dist < 0.15) return vec3(0.0);
        float c = dot(d / dist, hDir);
        float cone = smoothstep(0.84, 0.96, c);
        float att = cone / (1.0 + dist * dist * 0.020);
        return vec3(3.4, 2.45, 1.35) * att * hInt;
      }

      void main() {
        // Two depth bands in one draw call so 1500+ flakes stay densely visible across foreground & yard
        float isFar = step(0.56, aS.w);
        vec3 boxSz = mix(vec3(26.0, 16.0, 26.0), vec3(52.0, 24.0, 50.0), isFar);
        vec3 anchor = cameraPosition + mix(vec3(0.0, -1.8, -11.5), vec3(0.0, -2.0, -25.0), isFar);

        // Wind advection + swirling helical vortex tumble per flake
        float spdFac = 0.62 + 0.72 * fract(aS.w * 7.13);
        vec3 vel = uGale * spdFac;
        float ph = aS.x * 47.0 + aS.y * 31.0;
        float swirlFreq = 1.6 + aS.z * 2.1;
        vec3 swirl = vec3(
          sin(uTime * swirlFreq + ph) * 0.48 + cos(uTime * 0.9 + aS.y * 23.0) * 0.25,
          cos(uTime * (swirlFreq * 0.75) + aS.x * 39.0) * 0.28,
          sin(uTime * (swirlFreq * 0.85) + aS.z * 43.0) * 0.46
        );
        vec3 p = aS.xyz * boxSz + vel * uTime + swirl;
        p = mod(p - anchor, boxSz) - boxSz * 0.5;
        vec3 wp = anchor + p;

        // Strictly forbid snowflakes inside the room volume (z > -4.4)
        float outRoom = 1.0 - smoothstep(-4.62, -4.41, wp.z);
        float aboveGnd = smoothstep(-7.5, -6.75, wp.y);
        if (outRoom < 0.01 || aboveGnd < 0.01) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vAlpha = 0.0;
          vSoft = 0.5;
          vShape = 0.0;
          vUv = vec2(0.0);
          vColor = vec3(0.0);
          return;
        }

        vec3 rel = wp - cameraPosition;
        float dist = length(rel);
        vec3 edgeN = abs(p) / (boxSz * 0.5);
        float boxFade = 1.0 - smoothstep(0.74, 1.0, max(edgeN.x, max(edgeN.y, edgeN.z)));
        float fade = smoothstep(0.55, 1.9, dist) * boxFade * outRoom * aboveGnd;

        // Varied flake sizes: larger & bokeh-blurred near camera, crisp distant flecks
        float nearBokeh = 1.0 - smoothstep(0.8, 6.2, dist);
        float sizeRand = fract(aS.w * 13.37);
        float baseSz = mix(0.012, 0.044, sizeRand * sizeRand) * mix(1.0, 1.18, isFar);
        float sz = baseSz * (1.0 + nearBokeh * 2.15) * (1.0 + dist * 0.018);
        vSoft = mix(0.24, 0.49, nearBokeh);
        vShape = (1.0 - nearBokeh * 0.85) * (0.45 + 0.55 * fract(aS.z * 11.7));

        // Physically balanced winter lighting: cool blue-white in shade, golden backlit & warm in beams
        vec3 vDir = rel / max(dist, 0.001);
        float backSun = pow(max(dot(vDir, uSunDir), 1e-4), 3.4) * (1.0 - uNight);
        vec3 baseCol = mix(vec3(0.42, 0.52, 0.68), vec3(0.94, 0.96, 1.0), uDay);
        baseCol = mix(baseCol, vec3(0.36, 0.44, 0.58), uGolden);
        baseCol = mix(baseCol, vec3(0.14, 0.20, 0.34), uNight);
        baseCol += uSunCol * (0.16 + backSun * 1.15) * (1.0 - uNight);

        vec3 beamLight = headBoost(wp, uHeadPos0, uHeadDir0, uHeadInt0)
                       + headBoost(wp, uHeadPos1, uHeadDir1, uHeadInt1);

        // Warm illumination inside yard streetlamp cones
        for (int i = 0; i < 4; i++) {
          vec3 ld = wp - uLampPos[i];
          float dist2 = dot(ld, ld);
          if (dist2 < 120.0 && ld.y < 1.0) {
            float downCone = smoothstep(0.12, -0.38, ld.y / max(sqrt(dist2), 0.1));
            beamLight += vec3(1.85, 1.12, 0.46) * downCone / (1.0 + dist2 * 0.075) * uLampInt;
          }
        }

        float lightBoost = min(length(beamLight) * 0.35, 0.72);
        vColor = baseCol + beamLight;
        vAlpha = fade * (0.64 + lightBoost) * (1.0 - nearBokeh * 0.36);

        // Individual tumbling spin of each snowflake around its view normal
        float spinDir = aS.x > 0.5 ? 1.0 : -1.0;
        float spinAng = uTime * (1.8 + sizeRand * 4.2) * spinDir + aS.y * 6.28318;
        float cs = cos(spinAng), sn = sin(spinAng);
        vec2 centered = uv - 0.5;
        vUv = vec2(centered.x * cs - centered.y * sn, centered.x * sn + centered.y * cs);

        // Subtle wind elongation on fast distant flakes, round soft bokeh on close flakes
        vec3 c = (viewMatrix * vec4(wp, 1.0)).xyz;
        vec3 vd = (viewMatrix * vec4(vel, 0.0)).xyz;
        vec3 vdn = normalize(vd + vec3(0.0, -1e-4, 0.0));
        vec3 side = normalize(cross(vdn, normalize(c)) + vec3(1e-5, 0.0, 0.0));
        float streak = sz * (1.0 + min(length(vel) * 0.12, 0.55) * (1.0 - nearBokeh * 0.85));
        vec3 vPos = c + side * position.x * sz * 2.0 + vdn * position.y * streak * 2.0;
        gl_Position = projectionMatrix * vec4(vPos, 1.0);
      }`,
      fragmentShader: `
      varying vec2 vUv;
      varying float vAlpha, vSoft, vShape;
      varying vec3 vColor;
      void main() {
        float r = length(vUv);
        // Subtle 6-lobe snowflake irregularity so flake spin reads naturally in mid-distance
        float ang = atan(vUv.y, vUv.x + 1e-5);
        float crystal = 1.0 + 0.14 * vShape * cos(ang * 6.0);
        float a = smoothstep(0.48 * crystal, max(0.02, (0.48 - vSoft) * crystal), r) * vAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColor, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )

  const mesh = new THREE.Mesh(g, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 9
  mesh.name = 'snowfall'
  scene.add(mesh)
  return { mesh, count }
}

/** Segment vs OBB test (local space slab intersection). Returns hit t in [0, 1] or -1. */
function segmentOBB(ax, ay, az, bx, by, bz, obb, outNorm) {
  const dax = ax - obb.cx,
    day = ay - obb.cy,
    daz = az - obb.cz
  const dbx = bx - obb.cx,
    dby = by - obb.cy,
    dbz = bz - obb.cz
  const lax = dax * obb.cosY - daz * obb.sinY
  const laz = dax * obb.sinY + daz * obb.cosY
  const lbx = dbx * obb.cosY - dbz * obb.sinY
  const lbz = dbx * obb.sinY + dbz * obb.cosY

  const dx = lbx - lax,
    dy = dby - day,
    dz = lbz - laz
  let tmin = 0,
    tmax = 1
  let hitAxis = -1,
    hitSign = 1

  if (Math.abs(dx) < 1e-7) {
    if (lax < -obb.hx || lax > obb.hx) return -1
  } else {
    let t1 = (-obb.hx - lax) / dx,
      t2 = (obb.hx - lax) / dx,
      s = -1
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
      s = 1
    }
    if (t1 > tmin) {
      tmin = t1
      hitAxis = 0
      hitSign = s
    }
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return -1
  }
  if (Math.abs(dy) < 1e-7) {
    if (day < -obb.hy || day > obb.hy) return -1
  } else {
    let t1 = (-obb.hy - day) / dy,
      t2 = (obb.hy - day) / dy,
      s = -1
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
      s = 1
    }
    if (t1 > tmin) {
      tmin = t1
      hitAxis = 1
      hitSign = s
    }
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return -1
  }
  if (Math.abs(dz) < 1e-7) {
    if (laz < -obb.hz || laz > obb.hz) return -1
  } else {
    let t1 = (-obb.hz - laz) / dz,
      t2 = (obb.hz - laz) / dz,
      s = -1
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
      s = 1
    }
    if (t1 > tmin) {
      tmin = t1
      hitAxis = 2
      hitSign = s
    }
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return -1
  }

  if (hitAxis === 0) {
    outNorm.set(hitSign * obb.cosY, 0, -hitSign * obb.sinY)
  } else if (hitAxis === 1) {
    outNorm.set(0, hitSign, 0)
  } else if (hitAxis === 2) {
    outNorm.set(hitSign * obb.sinY, 0, hitSign * obb.cosY)
  } else {
    outNorm.set(0, 1, 0)
  }
  return tmin
}

/** Segment vs vertical cylinder test. Returns hit t in [0, 1] or -1. */
function segmentCylinder(ax, ay, az, bx, by, bz, cyl, outNorm) {
  const ox = ax - cyl.x,
    oz = az - cyl.z
  const dx = bx - ax,
    dz = bz - az
  const a = dx * dx + dz * dz
  const r2 = cyl.r * cyl.r
  if (a < 1e-8) {
    if (ox * ox + oz * oz <= r2 && ay >= cyl.yMin && ay <= cyl.yMax) {
      outNorm.set(0, 1, 0)
      return 0
    }
    return -1
  }
  const b = 2 * (ox * dx + oz * dz)
  const c = ox * ox + oz * oz - r2
  const disc = b * b - 4 * a * c
  if (disc < 0) return -1
  const t = (-b - Math.sqrt(disc)) / (2 * a)
  if (t < 0 || t > 1) return -1
  const hy = ay + (by - ay) * t
  if (hy < cyl.yMin || hy > cyl.yMax) return -1
  const nx = ox + dx * t
  const nz = oz + dz * t
  const nl = Math.hypot(nx, nz) || 1
  outNorm.set(nx / nl, 0.15, nz / nl).normalize()
  return t
}

/** Closest distance from segment AB to sphere center C. */
function segmentPointDistSq(ax, ay, az, bx, by, bz, cx, cy, cz, out) {
  const dx = bx - ax,
    dy = by - ay,
    dz = bz - az
  const l2 = dx * dx + dy * dy + dz * dz
  const t =
    l2 > 1e-8
      ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy + (cz - az) * dz) / l2))
      : 0
  const px = ax + dx * t - cx
  const py = ay + dy * t - cy
  const pz = az + dz * t - cz
  out.t = t
  out.distSq = px * px + py * py + pz * pz
}

export function createSnowSystem(
  scene,
  mats,
  U,
  tracker,
  { quality = 'high', car, parkedCarBoxes, treeColliders, shedPoints, getOnHit },
) {
  const snowfall = createSnowfall(scene, U, tracker, quality)
  const r = rng(1234)

  // 1. Active snowballs
  const ballGeo = tracker.geo(new THREE.IcosahedronGeometry(0.056, 1))
  const bp = ballGeo.attributes.position
  for (let i = 0; i < bp.count; i++) {
    const jitter = 0.88 + 0.24 * r()
    bp.setXYZ(i, bp.getX(i) * jitter, bp.getY(i) * jitter, bp.getZ(i) * jitter)
  }
  ballGeo.computeVertexNormals()
  const ballMesh = new THREE.InstancedMesh(ballGeo, mats.snowCap, MAX_BALLS)
  ballMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  ballMesh.frustumCulled = false
  ballMesh.visible = false
  ballMesh.castShadow = quality === 'high'
  tracker.mesh(ballMesh)
  scene.add(ballMesh)

  const balls = []
  for (let i = 0; i < MAX_BALLS; i++) {
    balls.push({
      active: false,
      px: 0,
      py: -99,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      trailTimer: 0,
    })
  }
  let nextBallSlot = 0

  // 2. Shared powder particle pool (snowball trail + 50-particle impact bursts + branch shedding)
  const powGeo = tracker.geo(new THREE.PlaneGeometry(1, 1))
  const powData = new Float32Array(MAX_POWDER * 3)
  powGeo.setAttribute('aPp', new THREE.InstancedBufferAttribute(powData, 3))
  const powMat = tracker.mat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uMap: { value: mats.textures.puffTex },
        uSunCol: U.uSunColor,
        uNight: U.uNight,
        uDay: U.uDay,
      },
      vertexShader: `
      attribute vec3 aPp;
      varying vec2 vUv;
      varying float vA;
      void main() {
        vUv = uv;
        vA = aPp.x;
        if (vA < 0.004) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        float c = cos(aPp.z), s = sin(aPp.z);
        vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * aPp.y;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 wp = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz + right * p.x + up * p.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
      fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uSunCol;
      uniform float uNight, uDay;
      varying vec2 vUv;
      varying float vA;
      void main() {
        float a = texture2D(uMap, vUv).a * vA;
        if (a < 0.008) discard;
        vec3 col = mix(mix(vec3(0.82, 0.88, 0.96), uSunCol, 0.34), vec3(0.30, 0.36, 0.52), uNight * 0.72);
        col = mix(col, vec3(0.95, 0.98, 1.0), uDay * 0.55);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
  const powMesh = new THREE.InstancedMesh(powGeo, powMat, MAX_POWDER)
  powMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  powMesh.frustumCulled = false
  powMesh.renderOrder = 8
  tracker.mesh(powMesh)
  scene.add(powMesh)

  const powders = []
  for (let i = 0; i < MAX_POWDER; i++) {
    powders.push({
      active: false,
      px: 0,
      py: -99,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 1,
      size0: 0.1,
      size1: 0.5,
      rot: 0,
      spin: 0,
      grav: 2.0,
      drag: 1.8,
      alphaMax: 0.8,
    })
  }
  let nextPowSlot = 0

  function spawnPowder(px, py, pz, vx, vy, vz, life, size0, size1, grav, drag, alphaMax) {
    const p = powders[nextPowSlot]
    nextPowSlot = (nextPowSlot + 1) % MAX_POWDER
    p.active = true
    p.px = px
    p.py = py
    p.pz = pz
    p.vx = vx
    p.vy = vy
    p.vz = vz
    p.age = 0
    p.life = life
    p.size0 = size0
    p.size1 = size1
    p.rot = r() * 6.28
    p.spin = (r() - 0.5) * 3.2
    p.grav = grav
    p.drag = drag
    p.alphaMax = alphaMax
  }

  // 3. Snowball splat clumps persisting for 60s
  const splatGeo = tracker.geo(new THREE.IcosahedronGeometry(0.11, 1))
  const spPos = splatGeo.attributes.position
  for (let i = 0; i < spPos.count; i++) {
    const sx = spPos.getX(i),
      sy = spPos.getY(i),
      sz = spPos.getZ(i)
    const lump = 0.78 + 0.42 * r()
    spPos.setXYZ(i, sx * lump * 1.15, Math.max(-0.02, sy * 0.36 * lump), sz * lump * 1.15)
  }
  splatGeo.computeVertexNormals()
  const splatMesh = new THREE.InstancedMesh(splatGeo, mats.snowCap, MAX_SPLATS)
  splatMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  splatMesh.frustumCulled = false
  splatMesh.visible = false
  splatMesh.receiveShadow = true
  tracker.mesh(splatMesh)
  scene.add(splatMesh)

  const splats = []
  for (let i = 0; i < MAX_SPLATS; i++) {
    splats.push({
      active: false,
      age: 0,
      px: 0,
      py: -99,
      pz: 0,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      scale: 1,
    })
  }
  let nextSplatSlot = 0

  // Pre-allocated scratch objects (zero allocations in update)
  const _m = new THREE.Matrix4()
  const _p = new THREE.Vector3()
  const _q = new THREE.Quaternion()
  const _s = new THREE.Vector3()
  const _up = new THREE.Vector3(0, 1, 0)
  const _hitNorm = new THREE.Vector3()
  const _bestNorm = new THREE.Vector3()
  const _tmpNorm = new THREE.Vector3()
  const _t1 = new THREE.Vector3()
  const _t2 = new THREE.Vector3()
  const _ptRes = { t: 0, distSq: 0 }
  const _zeroM = new THREE.Matrix4().makeScale(0, 0, 0)

  function spawnSplat(px, py, pz, norm) {
    const sp = splats[nextSplatSlot]
    nextSplatSlot = (nextSplatSlot + 1) % MAX_SPLATS
    sp.active = true
    sp.age = 0
    sp.px = px + norm.x * 0.015
    sp.py = py + norm.y * 0.015
    sp.pz = pz + norm.z * 0.015
    _q.setFromUnitVectors(_up, norm)
    sp.qx = _q.x
    sp.qy = _q.y
    sp.qz = _q.z
    sp.qw = _q.w
    sp.scale = 0.85 + r() * 0.45
    splatMesh.visible = true
  }

  function triggerImpact(kind, hx, hy, hz, norm) {
    if (Math.abs(norm.y) < 0.9) _t1.set(0, 1, 0).cross(norm).normalize()
    else _t1.set(1, 0, 0).cross(norm).normalize()
    _t2.crossVectors(norm, _t1).normalize()

    const isLight = kind === 'light'
    const burstCount = isLight ? 12 : 50
    for (let k = 0; k < burstCount; k++) {
      const a = r() * Math.PI * 2
      const spread = isLight ? 0.2 + r() * 0.6 : 0.7 + r() * 3.2
      const lift = isLight ? 0.1 + r() * 0.45 : 0.5 + r() * 2.8
      const vx = norm.x * lift + (_t1.x * Math.cos(a) + _t2.x * Math.sin(a)) * spread
      const vy =
        norm.y * lift +
        (_t1.y * Math.cos(a) + _t2.y * Math.sin(a)) * spread +
        (isLight ? 0.15 : 0.5)
      const vz = norm.z * lift + (_t1.z * Math.cos(a) + _t2.z * Math.sin(a)) * spread
      spawnPowder(
        hx + norm.x * 0.04,
        hy + norm.y * 0.04,
        hz + norm.z * 0.04,
        vx,
        vy,
        vz,
        isLight ? 0.3 + r() * 0.18 : 0.55 + r() * 0.65,
        isLight ? 0.06 + r() * 0.04 : 0.09 + r() * 0.1,
        isLight ? 0.2 + r() * 0.14 : 0.38 + r() * 0.48,
        isLight ? 1.6 : 3.6,
        isLight ? 2.6 : 2.4,
        isLight ? 0.24 : 0.78,
      )
    }

    if (!isLight) spawnSplat(hx, hy, hz, norm)

    const cb = getOnHit()
    if (typeof cb === 'function') {
      cb(kind, new THREE.Vector3(hx, hy, hz))
    }
  }

  function throwBall(origin, dir) {
    const b = balls[nextBallSlot]
    nextBallSlot = (nextBallSlot + 1) % MAX_BALLS
    const dl = Math.hypot(dir.x, dir.y, dir.z) || 1
    b.active = true
    b.age = 0
    b.trailTimer = 0
    b.px = origin.x
    b.py = origin.y
    b.pz = origin.z
    b.vx = (dir.x / dl) * BALL_SPEED
    b.vy = (dir.y / dl) * BALL_SPEED
    b.vz = (dir.z / dl) * BALL_SPEED
    ballMesh.visible = true
  }

  let shedTimer = 1.4
  let shedIndex = 0
  let prevAnyBall = false
  let ballShadowDirty = false

  function update(t, dt, motion) {
    // 1. Periodic branch snow shedding
    if (motion && dt > 0 && shedPoints.length > 0) {
      shedTimer -= dt
      if (shedTimer <= 0) {
        shedTimer = 2.0 + r() * 2.6
        const sp = shedPoints[shedIndex % shedPoints.length]
        shedIndex++
        const nPuffs = 14
        for (let k = 0; k < nPuffs; k++) {
          spawnPowder(
            sp.x + (r() - 0.5) * 0.55,
            sp.y + (r() - 0.5) * 0.15,
            sp.z + (r() - 0.5) * 0.55,
            U.uGale.value.x * 0.25 + (r() - 0.5) * 0.5,
            -0.35 - r() * 0.65,
            U.uGale.value.z * 0.25 + (r() - 0.5) * 0.5,
            1.6 + r() * 1.4,
            0.09 + r() * 0.08,
            0.34 + r() * 0.28,
            0.85,
            0.65,
            0.46,
          )
        }
      }
    }

    // 2. Active snowballs + continuous collision detection
    let anyBall = false
    for (let i = 0; i < MAX_BALLS; i++) {
      const b = balls[i]
      if (!b.active) {
        ballMesh.setMatrixAt(i, _zeroM)
        continue
      }
      if (dt > 0) {
        const ax = b.px,
          ay = b.py,
          az = b.pz
        const drag = Math.exp(-0.085 * dt)
        b.vx *= drag
        b.vz *= drag
        b.vy = (b.vy - 9.81 * dt) * drag
        const bx = ax + b.vx * dt
        const by = ay + b.vy * dt
        const bz = az + b.vz * dt
        b.age += dt

        b.trailTimer += dt
        if (b.trailTimer >= 0.022) {
          b.trailTimer = 0
          spawnPowder(
            ax,
            ay,
            az,
            U.uGale.value.x * 0.15 + (r() - 0.5) * 0.35,
            (r() - 0.5) * 0.35,
            U.uGale.value.z * 0.15 + (r() - 0.5) * 0.35,
            0.42 + r() * 0.22,
            0.06,
            0.22,
            0.6,
            1.5,
            0.42,
          )
        }

        let bestT = 2.0
        let bestKind = null
        let hitLightIdx = -1

        for (let li = 0; li < car.lights.length; li++) {
          const lp = car.lights[li].position
          const assistR = car.lights[li].broken ? 0.3 : 0.55
          segmentPointDistSq(ax, ay, az, bx, by, bz, lp.x, lp.y, lp.z, _ptRes)
          if (_ptRes.distSq <= assistR * assistR && _ptRes.t < bestT) {
            bestT = _ptRes.t
            if (!car.lights[li].broken) {
              bestKind = 'light'
              hitLightIdx = li
            } else {
              bestKind = 'car'
              hitLightIdx = -1
            }
            _bestNorm.set(ax - lp.x, ay - lp.y, az - lp.z).normalize()
          }
        }

        const tHero = segmentOBB(ax, ay, az, bx, by, bz, car.carCollider, _tmpNorm)
        if (tHero >= 0 && tHero < bestT) {
          bestT = tHero
          bestKind = 'car'
          hitLightIdx = -1
          _bestNorm.copy(_tmpNorm)
        }

        for (let ci = 0; ci < parkedCarBoxes.length; ci++) {
          const tCar = segmentOBB(ax, ay, az, bx, by, bz, parkedCarBoxes[ci], _tmpNorm)
          if (tCar >= 0 && tCar < bestT) {
            bestT = tCar
            bestKind = 'car'
            hitLightIdx = -1
            _bestNorm.copy(_tmpNorm)
          }
        }

        for (let ti = 0; ti < treeColliders.length; ti++) {
          const tTree = segmentCylinder(ax, ay, az, bx, by, bz, treeColliders[ti], _tmpNorm)
          if (tTree >= 0 && tTree < bestT) {
            bestT = tTree
            bestKind = 'tree'
            hitLightIdx = -1
            _bestNorm.copy(_tmpNorm)
          }
        }

        const gyB = yardHeight(bx, bz) + 0.045
        if (by <= gyB) {
          let lo = 0,
            hi = 1
          for (let s = 0; s < 4; s++) {
            const mid = (lo + hi) * 0.5
            const mx = ax + (bx - ax) * mid
            const my = ay + (by - ay) * mid
            const mz = az + (bz - az) * mid
            if (my <= yardHeight(mx, mz) + 0.045) hi = mid
            else lo = mid
          }
          if (hi < bestT) {
            bestT = hi
            bestKind = 'snow'
            hitLightIdx = -1
            const hx = ax + (bx - ax) * hi
            const hz = az + (bz - az) * hi
            const eps = 0.25
            const dhx = yardHeight(hx + eps, hz) - yardHeight(hx - eps, hz)
            const dhz = yardHeight(hx, hz + eps) - yardHeight(hx, hz - eps)
            _bestNorm.set(-dhx, 2 * eps, -dhz).normalize()
          }
        }

        if (bestKind !== null) {
          let hx = ax + (bx - ax) * bestT
          let hy = ay + (by - ay) * bestT
          let hz = az + (bz - az) * bestT
          if (bestKind === 'light' && hitLightIdx >= 0) {
            const lp = car.lights[hitLightIdx].position
            hx = lp.x
            hy = lp.y
            hz = lp.z
            car.breakLight(hitLightIdx)
          }
          b.active = false
          ballMesh.setMatrixAt(i, _zeroM)
          _hitNorm.copy(_bestNorm)
          triggerImpact(bestKind, hx, hy, hz, _hitNorm)
          continue
        }

        if (b.age > 8.0 || Math.abs(bx) > 95 || bz < -150 || bz > 15) {
          b.active = false
          ballMesh.setMatrixAt(i, _zeroM)
          continue
        }

        b.px = bx
        b.py = by
        b.pz = bz
      }

      anyBall = true
      _p.set(b.px, b.py, b.pz)
      _q.identity()
      _s.set(1, 1, 1)
      _m.compose(_p, _q, _s)
      ballMesh.setMatrixAt(i, _m)
    }
    ballMesh.visible = anyBall
    if (anyBall) ballMesh.instanceMatrix.needsUpdate = true
    if (anyBall || prevAnyBall) ballShadowDirty = true
    prevAnyBall = anyBall

    // 3. Shared powder particles
    let anyPow = false
    const wX = U.uGale.value.x * 0.2 * (motion ? 1 : 0)
    const wZ = U.uGale.value.z * 0.2 * (motion ? 1 : 0)
    for (let i = 0; i < MAX_POWDER; i++) {
      const p = powders[i]
      if (!p.active) {
        powData[i * 3] = 0
        continue
      }
      if (dt > 0) {
        p.age += dt
        if (p.age >= p.life) {
          p.active = false
          powData[i * 3] = 0
          continue
        }
        const dFac = Math.exp(-p.drag * dt)
        p.vx = (p.vx - wX) * dFac + wX
        p.vz = (p.vz - wZ) * dFac + wZ
        p.vy = (p.vy - p.grav * dt) * dFac
        p.px += p.vx * dt
        p.py += p.vy * dt
        p.pz += p.vz * dt
        p.rot += p.spin * dt
      }
      anyPow = true
      const f = p.age / p.life
      const alpha = Math.sin(Math.min(1, f * 3.5) * Math.PI * 0.5) * (1 - f) * (1 - f) * p.alphaMax
      _p.set(p.px, p.py, p.pz)
      _q.identity()
      _s.set(1, 1, 1)
      _m.compose(_p, _q, _s)
      powMesh.setMatrixAt(i, _m)
      powData[i * 3] = alpha
      powData[i * 3 + 1] = p.size0 + (p.size1 - p.size0) * Math.sqrt(f)
      powData[i * 3 + 2] = p.rot
    }
    powMesh.visible = anyPow
    if (anyPow) {
      powMesh.instanceMatrix.needsUpdate = true
      powMesh.geometry.attributes.aPp.needsUpdate = true
    }

    // 4. 60-second snow splats
    let anySplat = false
    for (let i = 0; i < MAX_SPLATS; i++) {
      const sp = splats[i]
      if (!sp.active) {
        splatMesh.setMatrixAt(i, _zeroM)
        continue
      }
      if (dt > 0) sp.age += dt
      if (sp.age >= SPLAT_LIFETIME) {
        sp.active = false
        splatMesh.setMatrixAt(i, _zeroM)
        continue
      }
      anySplat = true
      const fade =
        sp.age > SPLAT_LIFETIME - 6.0 ? Math.max(0, (SPLAT_LIFETIME - sp.age) / 6.0) : 1.0
      const sc = sp.scale * fade
      _p.set(sp.px, sp.py, sp.pz)
      _q.set(sp.qx, sp.qy, sp.qz, sp.qw)
      _s.set(sc, sc, sc)
      _m.compose(_p, _q, _s)
      splatMesh.setMatrixAt(i, _m)
    }
    splatMesh.visible = anySplat
    if (anySplat) splatMesh.instanceMatrix.needsUpdate = true
  }

  function consumeShadowDirty() {
    const d = ballShadowDirty
    ballShadowDirty = false
    return d
  }

  return {
    throwBall,
    update,
    consumeShadowDirty,
    instanceCount: snowfall.count + MAX_BALLS + MAX_POWDER + MAX_SPLATS,
  }
}
