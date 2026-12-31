// Atmospheric sky dome (golden / day / night blending), underlit torn winter clouds,
// compact dazzling sun with 3D halo sprite, additive volumetric sun shafts (god rays),
// stars with subtle horizon city glow, directional shadow sun, and PMREM environment.
import * as THREE from 'three'
import {
  BASE_Y,
  DAY_SUN_DIR,
  GOLDEN_SUN_DIR,
  NIGHT_MOON_DIR,
  canvasTex,
  safeMerge,
} from './utils.js'

const MOODS = {
  day: {
    zenith: new THREE.Color('#1d56a4'),
    mid: new THREE.Color('#6ca4de'),
    horizon: new THREE.Color('#cfe2f5'),
    sunGlow: new THREE.Color('#fff3d4'),
    sunCore: new THREE.Color('#fffaf0'),
    sunGlowStr: 1.15,
    sunDiscStr: 16.0,
    haloAlpha: 0.35,
    cloudLit: new THREE.Color('#f7fbff'),
    cloudShade: new THREE.Color('#96aec9'),
    cloudAlpha: 0.34,
    cityGlow: new THREE.Color('#000000'),
    sunColor: new THREE.Color('#fff6e8'),
    sunInt: 3.45,
    hemiSky: new THREE.Color('#78b4f4'),
    hemiGnd: new THREE.Color('#4f6a8c'),
    hemiInt: 0.76,
    envInt: 0.72,
    envGnd: new THREE.Color('#869bb5'),
    fogColor: new THREE.Color('#c8ddf0'),
    fogSunColor: new THREE.Color('#fff3dc'),
    fogDensity: 0.002,
    fogSunPower: 0.25,
    windowGlow: 0.02,
    lampGlow: 0.0,
  },
  golden: {
    // High-contrast winter sunset: cold blue-grey snow shadows (~(0.05,0.07,0.11) linear),
    // bright warm golden sun bands (~(1.0,0.60,0.28) linear), crisp sky reflections on car,
    // and barely-lit streetlamps (lampGlow ~0.30).
    zenith: new THREE.Color('#0b1830'),
    mid: new THREE.Color('#283d60'),
    horizon: new THREE.Color('#485772'),
    sunGlow: new THREE.Color('#ff9634'),
    sunCore: new THREE.Color('#ffd984'),
    sunGlowStr: 2.65,
    sunDiscStr: 32.0,
    haloAlpha: 0.88,
    cloudLit: new THREE.Color('#ffa246'),
    cloudShade: new THREE.Color('#1a2538'),
    cloudAlpha: 0.78,
    cityGlow: new THREE.Color('#261408'),
    sunColor: new THREE.Color('#ffc372'),
    sunInt: 17.0,
    hemiSky: new THREE.Color('#889ab6'),
    hemiGnd: new THREE.Color('#1e2c44'),
    hemiInt: 0.5,
    envInt: 0.48,
    envGnd: new THREE.Color('#3b4d6b'),
    fogColor: new THREE.Color('#293b5a'),
    fogSunColor: new THREE.Color('#f2a24c'),
    fogDensity: 0.0052,
    fogSunPower: 0.88,
    windowGlow: 0.48,
    lampGlow: 0.3,
  },
  night: {
    // Clean deep blue winter night with subtle warm amber horizon glow (no red patch)
    zenith: new THREE.Color('#020612'),
    mid: new THREE.Color('#071226'),
    horizon: new THREE.Color('#101e36'),
    sunGlow: new THREE.Color('#5a7bb8'),
    sunCore: new THREE.Color('#b8d0ff'),
    sunGlowStr: 0.24,
    sunDiscStr: 2.2,
    haloAlpha: 0.0,
    cloudLit: new THREE.Color('#232e46'),
    cloudShade: new THREE.Color('#060b16'),
    cloudAlpha: 0.36,
    cityGlow: new THREE.Color('#342414'),
    sunColor: new THREE.Color('#7a9cd8'),
    sunInt: 0.18,
    hemiSky: new THREE.Color('#16294c'),
    hemiGnd: new THREE.Color('#060b16'),
    hemiInt: 0.22,
    envInt: 0.13,
    envGnd: new THREE.Color('#080e1a'),
    fogColor: new THREE.Color('#0a1324'),
    fogSunColor: new THREE.Color('#122038'),
    fogDensity: 0.005,
    fogSunPower: 0.12,
    windowGlow: 1.0,
    lampGlow: 1.45,
  },
}

function makeSkyMaterial(U, shared, isEnv) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthFunc: THREE.LessEqualDepth,
    fog: false,
    uniforms: {
      uTime: U.uTime,
      uWind: U.uWind,
      uSunDir: U.uSunDir,
      uNight: U.uNight,
      uGolden: U.uGolden,
      uDay: U.uDay,
      uZenith: shared.zenith,
      uMid: shared.mid,
      uHorizon: shared.horizon,
      uSunGlow: shared.sunGlow,
      uSunCore: shared.sunCore,
      uSunGlowStr: shared.sunGlowStr,
      uSunDiscStr: shared.sunDiscStr,
      uCloudLit: shared.cloudLit,
      uCloudShade: shared.cloudShade,
      uCloudAlpha: shared.cloudAlpha,
      uCityGlow: shared.cityGlow,
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w;
      }`,
    fragmentShader: `
      uniform float uTime, uWind, uNight, uGolden, uDay, uSunGlowStr, uSunDiscStr, uCloudAlpha;
      uniform vec3 uSunDir, uZenith, uMid, uHorizon, uSunGlow, uSunCore, uCloudLit, uCloudShade, uCityGlow;
      varying vec3 vDir;

      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float h3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float n2(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x),
                   mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < ${isEnv ? 3 : 5}; i++) {
          s += a * n2(p);
          p = p * 2.06 + vec2(13.1, 7.7);
          a *= 0.5;
        }
        return s;
      }

      void main() {
        vec3 d = normalize(vDir);
        float y = clamp(d.y, 0.0, 1.0);

        // Quick vertical falloff into cold grey-blue mid-sky and dark upper zenith at golden hour
        float tMid = smoothstep(0.0, mix(0.24, 0.16, uGolden), y);
        float tZen = smoothstep(mix(0.16, 0.12, uGolden), mix(0.76, 0.58, uGolden), y);
        vec3 col = mix(uHorizon, uMid, tMid);
        col = mix(col, uZenith, tZen);

        // Localized yellow-orange sunset band near the horizon around the sun azimuth
        float mu = max(dot(d, uSunDir), 0.0);
        vec2 dHor = normalize(d.xz + vec2(1e-5, 0.0));
        vec2 sHor = normalize(uSunDir.xz + vec2(1e-5, 0.0));
        float azimMatch = max(dot(dHor, sHor), 0.0);
        float lowBand = exp(-y * mix(4.2, 7.2, uGolden));

        // Warm yellow-orange horizon glow tightly concentrated near the sun
        float sunsetBelt = pow(max(azimMatch, 1e-4), 2.2) * lowBand * uGolden;
        col += mix(uSunGlow, uSunCore, pow(max(mu, 1e-4), 6.0) * 0.65) * sunsetBelt * ${isEnv ? '0.42' : '1.45'};

        // Forward Mie glow + compact bright inner corona
        float muSafe = max(mu, 1e-4);
        float mieWide = pow(muSafe, 5.5) * 0.34 + pow(muSafe, 24.0) * 0.65;
        float mieTight = pow(muSafe, 180.0) * 1.95;
        col += mix(uSunGlow, uSunCore, clamp(pow(muSafe, 22.0), 0.0, 1.0))
             * (mieWide * (0.28 + 0.82 * lowBand) + mieTight) * uSunGlowStr * ${isEnv ? '0.24' : '1.0'};

        // Compact, dazzling solar disc (capped in PMREM env so shadow ambient stays crisp cool blue)
        float discEdge = mix(0.99990, 0.99994, uNight);
        float disc = smoothstep(discEdge - 0.00005, discEdge + 0.00004, mu);
        col += uSunCore * disc * uSunDiscStr * ${isEnv ? '0.05' : '1.0'} * smoothstep(-0.015, 0.025, d.y);

        ${
          isEnv
            ? `
        // Lift cool twilight blue upper sky in PMREM so car hood/doors reflect legible sky
        // and shaded snow receives clean cool blue sky bounce instead of orange bleed
        col += mix(vec3(0.05, 0.08, 0.14), vec3(0.02, 0.05, 0.13), tZen) * uGolden * smoothstep(-0.05, 0.25, d.y);
        `
            : ''
        }

        // Subtle warm horizon city glow at night (tight to horizon, no red overhead blotch)
        float cityMask = pow(max(1.0 - y, 1e-4), 13.0);
        col += uCityGlow * cityMask * (0.35 + 0.65 * smoothstep(-0.3, 0.5, -d.z));

        // Smooth below-horizon fill matching fog
        if (d.y < 0.0) {
          col = mix(col, uHorizon * 0.42, smoothstep(0.0, -0.16, d.y));
        }

        ${
          isEnv
            ? ''
            : `
        // Crisp winter stars at night
        if (uNight > 0.02 && d.y > 0.03) {
          vec3 cell = floor(d * 580.0);
          float star = step(0.9970, h3(cell));
          if (star > 0.5) {
            float tw = 0.65 + 0.35 * sin(uTime * (2.0 + h3(cell + 3.1) * 3.2) + h3(cell + 7.7) * 60.0);
            vec3 starCol = mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.93, 0.80), h3(cell + 11.3));
            col += starCol * tw * uNight * smoothstep(0.03, 0.20, y) * (0.50 + 0.95 * h3(cell + 19.1));
          }
        }

        // Torn, wind-swept winter clouds illuminated from UNDERNEATH by the low sun
        if (d.y > 0.015 && uCloudAlpha > 0.01) {
          float proj = 1.0 / (d.y + 0.13);
          vec2 uv = d.xz * proj * 0.40;
          vec2 drift = vec2(uTime * (0.004 + 0.009 * uWind), uTime * 0.002);
          vec2 p = uv + drift;

          // Domain-warped torn cloud deck
          vec2 q = vec2(fbm(p * 1.18), fbm(p * 1.18 + vec2(4.8, 2.3)));
          float n = fbm(p * 1.38 + q * 1.25);
          float detail = n2(p * 7.8 + q * 2.6);
          float dens = smoothstep(0.46, 0.74, n + (detail - 0.5) * 0.18);
          float wisp = smoothstep(0.58, 0.84, fbm(vec2(p.x * 0.72, p.y * 2.3) + 9.4)) * 0.42;
          float c = clamp(dens + wisp * (1.0 - dens), 0.0, 1.0);
          float hFade = smoothstep(0.015, 0.14, d.y) * (1.0 - smoothstep(0.86, 1.0, d.y) * 0.25);

          // Sample density shifted toward the sun / lower edge to estimate underlighting
          vec2 sunStep = (uSunDir.xz / max(length(uSunDir.xz), 1e-4)) * 0.22;
          float nSun = fbm((p - sunStep) * 1.38 + q * 1.25);
          float underEdge = clamp((n - nSun) * 3.2 + (1.0 - dens) * 0.45, 0.0, 1.0);
          float lowUnder = exp(-y * 3.6);
          float sunSide = pow(muSafe, 2.4) * 0.85 + pow(muSafe, 10.0) * 0.75;

          // Cloud tops/cores stay cold dark slate; undersides near the sun catch bright golden fire
          float litMix = clamp(underEdge * (0.28 + 0.85 * lowUnder) * (0.25 + 0.95 * sunSide), 0.0, 1.0);
          vec3 cCol = mix(uCloudShade, uCloudLit, litMix);
          cCol += uSunCore * pow(muSafe, 7.0) * underEdge * (0.35 + 0.85 * lowUnder) * uGolden * 0.95;

          // Distant clouds melt softly into horizon glow
          float horMelt = smoothstep(0.015, 0.22, y);
          col = mix(col, cCol, c * hFade * horMelt * uCloudAlpha);
        }
        `
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

/** Procedural soft multi-layer solar halo texture (warm corona + subtle atmospheric flare). */
function makeSunHaloTex(tracker) {
  return canvasTex(
    256,
    256,
    (ctx, w, h) => {
      const cx = w * 0.5,
        cy = h * 0.5
      ctx.clearRect(0, 0, w, h)
      // Broad soft golden corona
      const g1 = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.5)
      g1.addColorStop(0.0, 'rgba(255,250,230,1.0)')
      g1.addColorStop(0.05, 'rgba(255,228,165,0.92)')
      g1.addColorStop(0.14, 'rgba(255,176,84,0.42)')
      g1.addColorStop(0.32, 'rgba(255,134,48,0.14)')
      g1.addColorStop(0.62, 'rgba(255,112,36,0.032)')
      g1.addColorStop(1.0, 'rgba(255,96,28,0.0)')
      ctx.fillStyle = g1
      ctx.fillRect(0, 0, w, h)

      // Subtle winter ice-crystal horizontal halo streak
      ctx.save()
      ctx.translate(cx, cy)
      ctx.scale(1.0, 0.16)
      const g2 = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.48)
      g2.addColorStop(0.0, 'rgba(255,235,190,0.45)')
      g2.addColorStop(0.25, 'rgba(255,175,85,0.14)')
      g2.addColorStop(1.0, 'rgba(255,140,55,0.0)')
      ctx.fillStyle = g2
      ctx.beginPath()
      ctx.arc(0, 0, w * 0.48, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    },
    { srgb: true, repeat: null, aniso: 2, tracker },
  )
}

/**
 * Builds 7 soft inclined volumetric sun-ray ribbons passing through the gap between
 * buildings and through the foreground tree canopy along -GOLDEN_SUN_DIR.
 * Single merged mesh (1 draw call), additive and subtle.
 */
function createSunShafts(scene, U, tracker) {
  const lightDir = GOLDEN_SUN_DIR.clone().negate().normalize() // direction rays travel from sun into yard
  const worldUp = new THREE.Vector3(0, 1, 0)
  const sideA = new THREE.Vector3().crossVectors(lightDir, worldUp).normalize()
  const sideB = new THREE.Vector3().crossVectors(lightDir, sideA).normalize()

  // Soft inclined shafts aligned with building-gap sun stripes & left/mid tree canopies
  const specs = [
    // Streaming through the open gap between 12-story left and 9-story right buildings
    { origin: [-22.5, 10.2, -57.0], len: 54, width: 6.4, alpha: 0.15, phase: 0.2 },
    { origin: [-16.2, 8.8, -55.0], len: 52, width: 5.2, alpha: 0.17, phase: 1.7 },
    { origin: [-9.8, 7.6, -54.0], len: 50, width: 4.4, alpha: 0.18, phase: 3.1 },
    { origin: [-4.6, 6.8, -53.0], len: 46, width: 4.0, alpha: 0.14, phase: 4.5 },
    // Filtering gently through left spruce & birch crowns into the courtyard
    { origin: [-14.0, 4.2, -35.0], len: 30, width: 3.4, alpha: 0.15, phase: 2.3 },
    { origin: [-10.2, 2.6, -24.5], len: 26, width: 2.8, alpha: 0.14, phase: 5.2 },
    { origin: [-7.0, 2.8, -16.5], len: 22, width: 2.4, alpha: 0.13, phase: 6.4 },
  ]

  const geos = []
  const p0 = new THREE.Vector3()
  const p1 = new THREE.Vector3()
  const v = new THREE.Vector3()

  for (const sp of specs) {
    p0.set(sp.origin[0], sp.origin[1], sp.origin[2])
    p1.copy(p0).addScaledVector(lightDir, sp.len)

    // Crossed pair of inclined ribbons per shaft so it reads smoothly from all camera views
    for (let k = 0; k < 2; k++) {
      const ang = k * 1.12 + sp.phase * 0.2
      const hw = sp.width * 0.5
      const ax = sideA.x * Math.cos(ang) + sideB.x * Math.sin(ang)
      const ay = sideA.y * Math.cos(ang) + sideB.y * Math.sin(ang)
      const az = sideA.z * Math.cos(ang) + sideB.z * Math.sin(ang)
      // Normal perpendicular to ribbon plane
      const nx = lightDir.y * az - lightDir.z * ay
      const ny = lightDir.z * ax - lightDir.x * az
      const nz = lightDir.x * ay - lightDir.y * ax
      const nl = Math.hypot(nx, ny, nz) || 1

      const g = new THREE.BufferGeometry()
      const pos = new Float32Array(12)
      const norm = new Float32Array(12)
      const uv = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1])
      // Store (alpha, phase, 0) in vertex color so 1 draw call carries per-shaft variation
      const col = new Float32Array([
        sp.alpha,
        sp.phase / 7.0,
        1,
        sp.alpha,
        sp.phase / 7.0,
        1,
        sp.alpha,
        sp.phase / 7.0,
        1,
        sp.alpha,
        sp.phase / 7.0,
        1,
      ])

      // Spread slightly wider along the ray (conical sunbeam feel)
      const hwEnd = hw * 1.45
      const verts = [
        v.set(p0.x - ax * hw, p0.y - ay * hw, p0.z - az * hw).toArray(),
        v.set(p0.x + ax * hw, p0.y + ay * hw, p0.z + az * hw).toArray(),
        v.set(p1.x - ax * hwEnd, p1.y - ay * hwEnd, p1.z - az * hwEnd).toArray(),
        v.set(p1.x + ax * hwEnd, p1.y + ay * hwEnd, p1.z + az * hwEnd).toArray(),
      ]
      for (let i = 0; i < 4; i++) {
        pos[i * 3] = verts[i][0]
        pos[i * 3 + 1] = verts[i][1]
        pos[i * 3 + 2] = verts[i][2]
        norm[i * 3] = nx / nl
        norm[i * 3 + 1] = ny / nl
        norm[i * 3 + 2] = nz / nl
      }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      g.setAttribute('normal', new THREE.BufferAttribute(norm, 3))
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      g.setAttribute('color', new THREE.BufferAttribute(col, 3))
      g.setIndex([0, 1, 2, 2, 1, 3])
      geos.push(g)
    }
  }

  const merged = tracker.geo(safeMerge(geos))
  const mat = tracker.mat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      fog: false,
      uniforms: {
        uTime: U.uTime,
        uGolden: U.uGolden,
        uSunCol: U.uSunColor,
      },
      vertexShader: `
      varying vec2 vUv;
      varying vec3 vCol;
      varying vec3 vN, vV;
      void main() {
        vUv = uv;
        vCol = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vV = -mv.xyz;
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }`,
      fragmentShader: `
      uniform float uTime, uGolden;
      uniform vec3 uSunCol;
      varying vec2 vUv;
      varying vec3 vCol;
      varying vec3 vN, vV;

      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x),
                   mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        if (uGolden < 0.02) discard;
        // Soft bell fade across ribbon width and smooth taper along beam length
        float across = sin(vUv.x * 3.14159265);
        across = pow(max(across, 1e-4), 1.85);
        float along = smoothstep(0.0, 0.18, vUv.y) * pow(max(1.0 - smoothstep(0.15, 1.0, vUv.y), 1e-4), 1.5);
        // Hide edge-on planes smoothly so crossed ribbons never show a seam
        float viewFade = pow(max(abs(dot(normalize(vN), normalize(vV))), 1e-4), 1.25);

        // Streaky animated atmospheric dust/snow noise inside the shaft
        float ph = vCol.y * 7.0;
        float streak = n2(vec2(vUv.x * 5.5 + ph, vUv.y * 2.2 - uTime * 0.05)) * 0.65
                     + n2(vec2(vUv.x * 11.0 - uTime * 0.03, vUv.y * 5.0 + ph)) * 0.35;
        float noiseMod = 0.55 + 0.75 * streak;

        float a = across * along * viewFade * noiseMod * vCol.x * uGolden;
        if (a < 0.001) discard;
        vec3 col = mix(uSunCol, vec3(1.0, 0.80, 0.48), 0.35) * a;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )

  const mesh = new THREE.Mesh(merged, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  mesh.name = 'sunShafts'
  scene.add(mesh)
  return mesh
}

/**
 * Invisible shadow-only blockers placed in the plane of the distant buildings (z = -52.5)
 * with 4 calibrated openings so ~60% of the yard lies in cold blue shadow and 4 long
 * golden sun bands cut diagonally across the courtyard (hero car half-lit in band 2).
 */
function createShadowBlockers(scene, tracker) {
  const specs = [
    // [xMin, xMax] in z = -52.5 plane; gaps at [-24.5,-19.2], [-11.4,-7.7], [1.8,5.8], [16.5,20.8]
    [-46.0, -24.5],
    [-19.2, -11.4],
    [-7.7, 1.8],
    [5.8, 16.5],
    [20.8, 44.0],
  ]
  const geos = []
  for (const [x0, x1] of specs) {
    const w = x1 - x0
    const g = new THREE.BoxGeometry(w, 30.0, 0.6)
    g.translate((x0 + x1) * 0.5, BASE_Y + 14.0, -52.5)
    geos.push(g)
  }
  const merged = tracker.geo(safeMerge(geos))
  const mat = tracker.mat(
    new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
    }),
  )
  const mesh = new THREE.Mesh(merged, mat)
  mesh.castShadow = true
  mesh.receiveShadow = false
  mesh.frustumCulled = false
  mesh.name = 'goldenShadowBlockers'
  scene.add(mesh)
  return mesh
}

export function createSky(renderer, scene, U, tracker, quality = 'high') {
  const shared = {
    zenith: { value: new THREE.Color() },
    mid: { value: new THREE.Color() },
    horizon: { value: new THREE.Color() },
    sunGlow: { value: new THREE.Color() },
    sunCore: { value: new THREE.Color() },
    sunGlowStr: { value: 2.85 },
    sunDiscStr: { value: 34.0 },
    cloudLit: { value: new THREE.Color() },
    cloudShade: { value: new THREE.Color() },
    cloudAlpha: { value: 0.78 },
    cityGlow: { value: new THREE.Color() },
  }

  // Main visible sky dome (pinned to far plane in shader)
  const domeGeo = tracker.geo(new THREE.SphereGeometry(80, 40, 24))
  const domeMat = tracker.mat(makeSkyMaterial(U, shared, false))
  const dome = new THREE.Mesh(domeGeo, domeMat)
  dome.renderOrder = -10
  dome.frustumCulled = false
  scene.add(dome)

  // 3D Solar halo sprite positioned at far sky distance along sunDir (occluded naturally by buildings & trees!)
  const sunHaloTex = makeSunHaloTex(tracker)
  const sunHaloMat = tracker.mat(
    new THREE.SpriteMaterial({
      map: sunHaloTex,
      color: new THREE.Color('#ffaa4a'),
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.92,
      depthTest: true,
      depthWrite: false,
      fog: false,
    }),
  )
  const sunHalo = new THREE.Sprite(sunHaloMat)
  sunHalo.scale.set(135, 135, 1)
  sunHalo.renderOrder = -2
  sunHalo.frustumCulled = false
  scene.add(sunHalo)

  // Volumetric additive sun shafts through trees & between buildings (golden hour)
  const sunShafts = createSunShafts(scene, U, tracker)

  // Invisible shadow-only blockers carving ~60% cold blue shadows + 4 golden sun stripes
  const shadowBlockers = quality === 'high' ? createShadowBlockers(scene, tracker) : null

  // Private environment scene for PMREM reflections matching the live sky
  const envScene = new THREE.Scene()
  const envDomeGeo = tracker.geo(new THREE.SphereGeometry(80, 24, 14))
  const envDomeMat = tracker.mat(makeSkyMaterial(U, shared, true))
  envScene.add(new THREE.Mesh(envDomeGeo, envDomeMat))
  const envGndGeo = tracker.geo(new THREE.CircleGeometry(110, 24))
  envGndGeo.rotateX(-Math.PI / 2)
  const envGndMat = tracker.mat(new THREE.MeshBasicMaterial({ color: 0x3b4d6b }))
  const envGnd = new THREE.Mesh(envGndGeo, envGndMat)
  envGnd.position.y = -4
  envScene.add(envGnd)

  const pmrem = new THREE.PMREMGenerator(renderer)
  let envRT = null

  // Directional key light (sun / moon) with courtyard + blocker shadow coverage on high, off on low
  const sun = new THREE.DirectionalLight(0xffc372, 17.0)
  const useShadows = quality === 'high'
  sun.castShadow = useShadows
  if (useShadows) {
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -0.00035
    sun.shadow.normalBias = 0.025
    sun.shadow.radius = 2.4
    const half = 40
    sun.shadow.camera.left = -half
    sun.shadow.camera.right = half
    sun.shadow.camera.top = half
    sun.shadow.camera.bottom = -half
    sun.shadow.camera.near = 10
    sun.shadow.camera.far = 185
    sun.shadow.camera.updateProjectionMatrix()
  }
  scene.add(sun, sun.target)

  const hemi = new THREE.HemisphereLight(0x889ab6, 0x1e2c44, 0.5)
  scene.add(hemi)

  scene.fog = new THREE.FogExp2(0x293b5a, 0.0052)

  // Public sunDir mutated in place so external callers always read current direction
  const sunDir = GOLDEN_SUN_DIR.clone()
  const moodWeights = { day: 0, golden: 1, night: 0 }
  const lastBaked = { day: -1, golden: -1, night: -1 }
  const lastShadowMood = { day: -1, golden: -1, night: -1 }
  let envDirty = true
  let shadowDirty = true

  // Pre-allocated scratch objects
  const _c = new THREE.Color()
  const _camOrigin = new THREE.Vector3(1.32, 1.55, -4.45)
  const blendColor = (out, k, wD, wG, wN) => {
    out.setRGB(0, 0, 0)
    _c.copy(MOODS.day[k]).multiplyScalar(wD)
    out.add(_c)
    _c.copy(MOODS.golden[k]).multiplyScalar(wG)
    out.add(_c)
    _c.copy(MOODS.night[k]).multiplyScalar(wN)
    out.add(_c)
  }
  const blendNum = (k, wD, wG, wN) => MOODS.day[k] * wD + MOODS.golden[k] * wG + MOODS.night[k] * wN

  // Snaps directional shadow target to texel grid centered on the yard & blockers
  function positionSun() {
    const cx = 2.0
    const cy = BASE_Y
    const cz = -27.0
    if (useShadows) {
      const texel = (2 * 40) / sun.shadow.mapSize.x
      sun.target.position.set(Math.round(cx / texel) * texel, cy, Math.round(cz / texel) * texel)
    } else {
      sun.target.position.set(cx, cy, cz)
    }
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 95)
    sun.target.updateMatrixWorld()
  }

  function setMood({ day = 0, golden = 0, night = 0 } = {}) {
    let wD = Math.max(0, day)
    let wG = Math.max(0, golden)
    let wN = Math.max(0, night)
    const sum = wD + wG + wN
    if (sum < 1e-5) {
      wG = 1
    } else {
      wD /= sum
      wG /= sum
      wN /= sum
    }
    moodWeights.day = wD
    moodWeights.golden = wG
    moodWeights.night = wN

    U.uDay.value = wD
    U.uGolden.value = wG
    U.uNight.value = wN

    // Smoothly blend sun/moon direction in place
    sunDir
      .set(
        DAY_SUN_DIR.x * wD + GOLDEN_SUN_DIR.x * wG + NIGHT_MOON_DIR.x * wN,
        DAY_SUN_DIR.y * wD + GOLDEN_SUN_DIR.y * wG + NIGHT_MOON_DIR.y * wN,
        DAY_SUN_DIR.z * wD + GOLDEN_SUN_DIR.z * wG + NIGHT_MOON_DIR.z * wN,
      )
      .normalize()
    U.uSunDir.value.copy(sunDir)

    blendColor(shared.zenith.value, 'zenith', wD, wG, wN)
    blendColor(shared.mid.value, 'mid', wD, wG, wN)
    blendColor(shared.horizon.value, 'horizon', wD, wG, wN)
    blendColor(shared.sunGlow.value, 'sunGlow', wD, wG, wN)
    blendColor(shared.sunCore.value, 'sunCore', wD, wG, wN)
    blendColor(shared.cloudLit.value, 'cloudLit', wD, wG, wN)
    blendColor(shared.cloudShade.value, 'cloudShade', wD, wG, wN)
    blendColor(shared.cityGlow.value, 'cityGlow', wD, wG, wN)
    shared.sunGlowStr.value = blendNum('sunGlowStr', wD, wG, wN)
    shared.sunDiscStr.value = blendNum('sunDiscStr', wD, wG, wN)
    shared.cloudAlpha.value = blendNum('cloudAlpha', wD, wG, wN)

    const hAlpha = blendNum('haloAlpha', wD, wG, wN)
    sunHalo.visible = hAlpha > 0.02
    sunHaloMat.opacity = hAlpha
    sunHaloMat.color.copy(shared.sunGlow.value).lerp(shared.sunCore.value, 0.35)
    const haloSz = 128 + 38 * wG
    sunHalo.scale.set(haloSz, haloSz, 1)

    sunShafts.visible = wG > 0.02
    if (shadowBlockers) shadowBlockers.visible = wG > 0.05

    blendColor(sun.color, 'sunColor', wD, wG, wN)
    sun.intensity = blendNum('sunInt', wD, wG, wN)
    U.uSunColor.value.copy(sun.color)

    blendColor(hemi.color, 'hemiSky', wD, wG, wN)
    blendColor(hemi.groundColor, 'hemiGnd', wD, wG, wN)
    hemi.intensity = blendNum('hemiInt', wD, wG, wN)

    scene.environmentIntensity = blendNum('envInt', wD, wG, wN)
    blendColor(envGndMat.color, 'envGnd', wD, wG, wN)

    blendColor(scene.fog.color, 'fogColor', wD, wG, wN)
    scene.fog.density = blendNum('fogDensity', wD, wG, wN)
    blendColor(U.uFogSunColor.value, 'fogSunColor', wD, wG, wN)
    U.uFogSunPower.value = blendNum('fogSunPower', wD, wG, wN)

    U.uWindowGlow.value = blendNum('windowGlow', wD, wG, wN)
    U.uLampGlow.value = blendNum('lampGlow', wD, wG, wN)
    U.uLampInt.value = U.uLampGlow.value

    positionSun()

    // Mark PMREM dirty only if mood moved noticeably
    const diff =
      Math.abs(wD - lastBaked.day) +
      Math.abs(wG - lastBaked.golden) +
      Math.abs(wN - lastBaked.night)
    if (diff > 0.035) envDirty = true

    // Mark shadow map dirty only when mood / sun direction changes
    const sDiff =
      Math.abs(wD - lastShadowMood.day) +
      Math.abs(wG - lastShadowMood.golden) +
      Math.abs(wN - lastShadowMood.night)
    if (sDiff > 0.002) {
      shadowDirty = true
      lastShadowMood.day = wD
      lastShadowMood.golden = wG
      lastShadowMood.night = wN
    }
  }

  function isEnvDirty() {
    return envDirty
  }

  function consumeShadowDirty() {
    const d = shadowDirty
    shadowDirty = false
    return d
  }

  /**
   * Compiles the shaders of the reflections in the background. The heaviest one is inside
   * PMREMGenerator, and three would stop the whole page for it.
   */
  async function prepare(camera) {
    const jobs = [envScene]
    pmrem._setSize?.(256)
    const target = pmrem._allocateTargets?.()
    if (pmrem._ggxMaterial) jobs.push(new THREE.Mesh(envDomeGeo, pmrem._ggxMaterial))
    await Promise.all(jobs.map((job) => renderer.compileAsync(job, camera)))
    target?.dispose()
  }

  function bakeEnvIfNeeded() {
    if (!envDirty) return false
    const prevRT = envRT
    envRT = pmrem.fromScene(envScene, 0, 1, 200)
    scene.environment = envRT.texture
    if (prevRT) prevRT.dispose()
    lastBaked.day = moodWeights.day
    lastBaked.golden = moodWeights.golden
    lastBaked.night = moodWeights.night
    envDirty = false
    return true
  }

  function update(camera) {
    const camP = camera ? camera.position : _camOrigin
    dome.position.copy(camP)
    // Keep sun halo sprite behind CHP smokestacks (~236m) and buildings, inside camera.far (650m)
    sunHalo.position.copy(camP).addScaledVector(sunDir, 420)
  }

  function dispose() {
    if (envRT) {
      envRT.dispose()
      envRT = null
    }
    pmrem.dispose()
  }

  setMood({ day: 0, golden: 1, night: 0 })
  return {
    sun,
    hemi,
    sunDir,
    moodWeights,
    setMood,
    isEnvDirty,
    consumeShadowDirty,
    prepare,
    bakeEnvIfNeeded,
    update,
    dispose,
  }
}
