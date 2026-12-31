// Residential 9- and 12-story panel blocks (beige & grey concrete, sunlit in day,
// crisp backlit silhouette with warm rim edges at golden hour), rich instanced windows
// (curtains, potted flowers on sills, chandelier silhouettes, whitish frames in day),
// varied balconies (open iron railings, glazed loggias, and clotheslines with laundry),
// distant striped CHP stacks with huge billowing backlit smoke plumes drifting across
// half the sky, roof vent steam + basement window steam near entrances, playground,
// benches, clean UV brick transformer booth, wires, warm street lamps, and lofted parked cars.
import * as THREE from 'three'
import {
  BASE_Y,
  Kit,
  PARKED_CARS,
  canvasTex,
  place,
  placeEuler,
  rng,
  safeMerge,
  strutMatrix,
  tintGeo,
  yardHeight,
} from './utils.js'
import { applyAtmosphericFog, applyBacklitRim } from './materials.js'
import { buildParkedCarGeometries } from './car.js'

// ------------------------------------------------------------------ 3D Noise for Volumetric Smoke
function createNoise3D(tracker) {
  const N = 64
  const acc = new Float32Array(N * N * N)
  const r = rng(509)
  for (const [P, amp] of [
    [4, 0.5],
    [8, 0.27],
    [16, 0.15],
    [32, 0.08],
  ]) {
    const L = new Float32Array(P * P * P)
    for (let i = 0; i < L.length; i++) L[i] = r()
    const f = P / N
    const at = (x, y, z) => L[(x % P) + (y % P) * P + (z % P) * P * P]
    const sm = (t) => t * t * (3 - 2 * t)
    const lerp = (a, b, t) => a + (b - a) * t
    for (let z = 0, i = 0; z < N; z++) {
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++, i++) {
          const X = (x * f) | 0,
            Y = (y * f) | 0,
            Z = (z * f) | 0
          const u = sm(x * f - X),
            v = sm(y * f - Y),
            w = sm(z * f - Z)
          acc[i] +=
            amp *
            lerp(
              lerp(
                lerp(at(X, Y, Z), at(X + 1, Y, Z), u),
                lerp(at(X, Y + 1, Z), at(X + 1, Y + 1, Z), u),
                v,
              ),
              lerp(
                lerp(at(X, Y, Z + 1), at(X + 1, Y, Z + 1), u),
                lerp(at(X, Y + 1, Z + 1), at(X + 1, Y + 1, Z + 1), u),
                v,
              ),
              w,
            )
        }
      }
    }
  }
  let lo = 1e9,
    hi = -1e9
  for (let i = 0; i < acc.length; i++) {
    if (acc[i] < lo) lo = acc[i]
    if (acc[i] > hi) hi = acc[i]
  }
  const data = new Uint8Array(acc.length)
  const inv = 255 / Math.max(hi - lo, 1e-5)
  for (let i = 0; i < acc.length; i++) data[i] = (acc[i] - lo) * inv
  const tex = new THREE.Data3DTexture(data, N, N, N)
  tex.format = THREE.RedFormat
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping
  tex.unpackAlignment = 1
  tex.needsUpdate = true
  tracker.tex(tex)
  return tex
}

/**
 * Dense, true-3D-radius raymarched CHP smoke plume:
 * starts at chimney diameter, widens 3x by ~40m, then swells and merges into a heavy
 * dark-grey billowing industrial trail across a third of the sky. Small dense cauliflower
 * billows, ragged sunlit edge, dark core, golden rim facing the sun.
 */
function createVolumetricPlume(
  noiseTex,
  U,
  scene,
  tracker,
  {
    origin,
    height = 62,
    r0 = 1.45,
    spread = 23.0,
    drift = [165, 18],
    rise = 5.2,
    density = 3.45,
    scale = 0.064,
    steps = 60,
    renderOrder = 4,
  },
) {
  const R = r0 + spread
  const pad = R * 1.32
  const lo = new THREE.Vector3(Math.min(0, drift[0]) - pad, -3.5, Math.min(0, drift[1]) - pad)
  const hi = new THREE.Vector3(
    Math.max(0, drift[0]) + pad,
    height + pad * 0.85,
    Math.max(0, drift[1]) + pad,
  )
  const g = tracker.geo(new THREE.BoxGeometry(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z))
  g.translate((lo.x + hi.x) * 0.5, (lo.y + hi.y) * 0.5, (lo.z + hi.z) * 0.5)

  const mat = tracker.mat(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      uniforms: {
        uN: { value: noiseTex },
        uTime: U.uTime,
        uSun: U.uSunDir,
        uSunCol: U.uSunColor,
        uGolden: U.uGolden,
        uNight: U.uNight,
        uFogCol: { value: scene.fog.color },
        uFogSunCol: U.uFogSunColor,
        uFogSunPower: U.uFogSunPower,
        uFogDens: { value: scene.fog.density },
        uPos: { value: origin.clone() },
        uLo: { value: lo },
        uHi: { value: hi },
        uH: { value: height },
        uR0: { value: r0 },
        uSpread: { value: spread },
        uDrift: { value: new THREE.Vector2(drift[0], drift[1]) },
        uRise: { value: rise },
        uDens: { value: density },
        uScale: { value: scale },
        uLit: { value: new THREE.Color('#ffbe62') },
        uShade: { value: new THREE.Color('#1a1e28') },
      },
      vertexShader: `
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
      fragmentShader: `
      precision highp sampler3D;
      uniform sampler3D uN;
      uniform vec3 uPos, uLo, uHi, uSun, uSunCol, uLit, uShade, uFogCol, uFogSunCol;
      uniform vec2 uDrift;
      uniform float uTime, uH, uR0, uSpread, uRise, uDens, uScale, uGolden, uNight, uFogDens, uFogSunPower;
      varying vec3 vW;

      vec3 curvePos(float s) {
        float a = max(s, 1e-4);
        return vec3(uDrift.x * pow(a, 1.38), uH * pow(a, 0.62), uDrift.y * pow(a, 1.35));
      }
      float plumeR(float s) {
        return uR0 + uSpread * pow(max(s, 1e-4), 1.44);
      }
      float closestS(vec3 p) {
        float sx = pow(clamp(p.x / max(uDrift.x, 1.0), 0.0, 1.0), 1.0 / 1.38);
        float sy = pow(clamp(p.y / max(uH, 1.0), 0.0, 1.0), 1.0 / 0.62);
        float s = clamp(mix(sy, sx, smoothstep(0.04, 0.35, sx)), 0.0, 1.0);
        for (int it = 0; it < 2; it++) {
          vec3 c0 = curvePos(s);
          vec3 dc = curvePos(min(s + 0.012, 1.0)) - c0;
          s = clamp(s + dot(p - c0, dc) * 0.012 / (dot(dc, dc) + 1e-4), 0.0, 1.0);
        }
        return s;
      }

      float gN;

      float dens(vec3 p) {
        if (p.y < -0.4 || p.x < -uR0 * 3.0) return 0.0;
        float s = closestS(p);
        if (s >= 0.999) return 0.0;
        float r = plumeR(s);
        float d3 = length(p - curvePos(s));
        float edge = 1.0 - d3 / r;
        if (edge < -0.58) return 0.0;

        vec3 flow = vec3(uDrift.x * 0.075, uRise, uDrift.y * 0.075) * uTime;
        vec3 q = (p + uPos - flow) * uScale;
        // Rolling billowy curl warp
        vec3 warp = (texture(uN, q * 0.58 + 0.31).rgr - 0.5) * 0.44;
        vec3 qw = q + warp;
        // Tight dense cauliflower puffs (small clumps, NOT smooth fog!)
        float b1 = 1.0 - abs(texture(uN, qw * 1.15).r * 2.0 - 1.0);
        float b2 = 1.0 - abs(texture(uN, qw * 2.65 + 0.41).r * 2.0 - 1.0);
        float b3 = texture(uN, qw * 5.60 + 0.17).r;
        float puff = b1 * b1 * 0.48 + b2 * b2 * 0.34 + b3 * 0.18;
        gN = puff;

        // Sharp ragged edge + dense core staying heavy well downwind across the sky
        float env = smoothstep(0.06, 0.32, edge + (puff - 0.46) * mix(0.95, 1.85, s));
        float ends = smoothstep(-0.2, 1.4, p.y) * smoothstep(1.0, 0.62, s);
        return env * mix(2.55, 0.68, pow(max(s, 1e-4), 0.72)) * ends * uDens;
      }

      void main() {
        vec3 ro = cameraPosition - uPos;
        vec3 rd = normalize(vW - cameraPosition);
        vec3 inv = 1.0 / rd;
        vec3 a = (uLo - ro) * inv, b = (uHi - ro) * inv;
        vec3 mn = min(a, b), mx = max(a, b);
        float t = max(max(mn.x, max(mn.y, mn.z)), 0.0);
        float t1 = min(mx.x, min(mx.y, mx.z));
        if (t1 <= t) discard;

        float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float fwd = pow(max(dot(rd, uSun), 1e-4), 3.4);
        float silver = (0.55 + 2.35 * uGolden) * fwd;

        float T = 1.0;
        float avgT = 0.0;
        vec3 C = vec3(0.0);
        bool inside = false;

        for (int i = 0; i < ${steps}; i++) {
          if (t >= t1) break;
          vec3 p = ro + rd * t;
          float s = closestS(p);
          float r = plumeR(s);
          float gap = length(p - curvePos(s)) - r * 1.48;
          if (gap > 0.0) {
            t += max(gap * 0.58, r * 0.14 + 0.35);
            inside = false;
            continue;
          }
          float dt = max(r * 0.16, 0.52);
          if (!inside) { inside = true; t += dt * jit; p = ro + rd * t; }
          float d = dens(p);
          if (d > 0.01) {
            float bil = 0.34 + 1.28 * smoothstep(0.28, 0.70, gN);
            float occ = 0.0, l = r * 0.24;
            for (int k = 1; k <= 3; k++) occ += dens(p + uSun * l * float(k));
            // Steep attenuation keeps middle heavy dark grey while sun-facing edge glows gold
            float direct = exp(-occ * l * 1.45);
            float powder = 1.0 - exp(-d * 2.1);
            float multi = exp(-occ * l * 0.22) * 0.14;
            vec3 coreCol = uShade * (0.36 + 0.52 * s) * (1.12 - 0.50 * min(d, 1.5));
            vec3 rimCol = uLit * (direct * (0.72 + silver * (0.65 + 0.75 * powder)) + multi);
            vec3 c = (coreCol + rimCol) * bil;
            float al = 1.0 - exp(-d * dt * 1.25);
            C += T * al * c;
            avgT += T * al * t;
            T *= 1.0 - al;
            if (T < 0.015) break;
          }
          t += dt;
        }

        float alpha = 1.0 - T;
        if (alpha < 0.01) discard;
        vec3 col = C / alpha;

        // Moderate aerial haze so dark-grey heavy plume reads clearly without washing out
        float dist = avgT / alpha;
        float sunAmt = pow(max(dot(rd, uSun), 1e-4), 4.0);
        float fAmt = 1.0 - exp(-dist * dist * uFogDens * uFogDens * 0.18);
        vec3 fCol = mix(uFogCol, uFogSunCol, clamp(sunAmt * uFogSunPower, 0.0, 0.88));
        col = mix(col, fCol, clamp(fAmt, 0.0, 0.36));

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )

  const m = new THREE.Mesh(g, mat)
  m.position.copy(origin)
  m.frustumCulled = false
  m.renderOrder = renderOrder
  scene.add(m)
  return { mesh: m, mat }
}

/**
 * Builds 3 atmospheric receding silhouette layers of distant city blocks & winter tree ridges
 * behind and beside the CHP plant, each progressively lighter & softer in aerial perspective.
 */
function buildDistantHorizonLayers(scene, U, tracker) {
  const r = rng(1801)
  const geos = []

  // Encode (layerHaze, heightNorm, shadeVar) into vertex color for 1-draw-call aerial perspective
  const addSilhouette = (geo, haze, yBot, yTop, shade) => {
    const pos = geo.attributes.position
    const col = new Float32Array(pos.count * 3)
    const span = Math.max(yTop - yBot, 0.5)
    for (let i = 0; i < pos.count; i++) {
      const hf = Math.max(0, Math.min(1, (pos.getY(i) - yBot) / span))
      col[i * 3] = haze
      col[i * 3 + 1] = hf
      col[i * 3 + 2] = shade
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    geos.push(geo)
  }

  // Helper: jagged distant tree-ridge silhouette cluster (low-poly rounded/conical clumps)
  const addTreeCluster = (cx, baseY, cz, width, height, haze) => {
    const n = 3 + Math.floor(r() * 3)
    for (let k = 0; k < n; k++) {
      const ox = (k / (n - 1) - 0.5) * width + (r() - 0.5) * 2.5
      const h = height * (0.62 + r() * 0.5)
      const rad = (width / n) * (0.65 + r() * 0.4)
      const cone = new THREE.ConeGeometry(rad, h, 5)
      cone.scale(1.0, 1.0, 0.45)
      cone.rotateY(r() * Math.PI)
      cone.translate(cx + ox, baseY + h * 0.45, cz + (r() - 0.5) * 4.0)
      addSilhouette(cone, haze, baseY, baseY + h, 0.82 + r() * 0.18)
    }
  }

  // Layer 1 (nearest distant urban/tree ridge, z ~ -138..-156, haze 0.44): stays below CHP stack tops
  const l1Base = -11.5
  for (let x = -180; x <= 110; x += 13 + r() * 10) {
    const z = -140 - r() * 16
    if (r() < 0.55) {
      const w = 11 + r() * 14
      const h = 8.5 + r() * 5.8 // tops around y = -3..+2.8 (well below CHP stacks!)
      const b = new THREE.BoxGeometry(w, h, 7)
      b.translate(x, l1Base + h * 0.5, z)
      addSilhouette(b, 0.44, l1Base, l1Base + h, 0.85 + r() * 0.15)
    } else {
      addTreeCluster(x, l1Base, z, 14 + r() * 12, 7.5 + r() * 4.5, 0.44)
    }
  }

  // Layer 2 (mid-distance city microdistrict behind CHP, z ~ -268..-296, haze 0.68)
  const l2Base = -13.5
  for (let x = -235; x <= 145; x += 16 + r() * 12) {
    const z = -268 - r() * 26
    // Keep slightly lower right behind the 3 CHP chimney tops (-75..-38) so stacks stay iconic
    const behindStacks = x > -78 && x < -36
    if (r() < 0.62) {
      const w = 14 + r() * 18
      const h = behindStacks ? 12 + r() * 6.5 : 16 + r() * 13.5
      const b = new THREE.BoxGeometry(w, h, 9)
      b.translate(x, l2Base + h * 0.5, z)
      addSilhouette(b, 0.68, l2Base, l2Base + h, 0.88 + r() * 0.12)
    } else {
      addTreeCluster(x, l2Base, z, 18 + r() * 16, 10 + r() * 6.5, 0.68)
    }
  }

  // Layer 3 (far soft horizon skyline & wooded ridge, z ~ -365..-405, haze 0.85)
  const l3Base = -14.5
  for (let x = -280; x <= 185; x += 20 + r() * 14) {
    const z = -365 - r() * 36
    if (r() < 0.6) {
      const w = 18 + r() * 24
      const h = 25 + r() * 18 // tall enough in perspective to peek softly above Layer 2
      const b = new THREE.BoxGeometry(w, h, 10)
      b.translate(x, l3Base + h * 0.5, z)
      addSilhouette(b, 0.85, l3Base, l3Base + h, 0.92 + r() * 0.08)
    } else {
      addTreeCluster(x, l3Base, z, 26 + r() * 20, 18 + r() * 10, 0.85)
    }
  }

  const merged = tracker.geo(safeMerge(geos))
  const mat = tracker.mat(
    new THREE.ShaderMaterial({
      fog: false,
      vertexColors: true,
      uniforms: {
        uSunDir: U.uSunDir,
        uSunColor: U.uSunColor,
        uDay: U.uDay,
        uGolden: U.uGolden,
        uNight: U.uNight,
        uFogColor: { value: scene.fog.color },
        uFogSunColor: U.uFogSunColor,
        uFogSunPower: U.uFogSunPower,
      },
      vertexShader: `
      varying vec3 vW;
      varying vec3 vCol;
      void main() {
        vCol = color;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
      fragmentShader: `
      uniform vec3 uSunDir, uSunColor, uFogColor, uFogSunColor;
      uniform float uDay, uGolden, uNight, uFogSunPower;
      varying vec3 vW, vCol;
      void main() {
        float haze = vCol.x;
        float hf = vCol.y;
        float shade = vCol.z;

        // Cool slate distant silhouette tint per mood
        vec3 baseGold = vec3(0.11, 0.14, 0.22);
        vec3 baseDay = vec3(0.42, 0.50, 0.62);
        vec3 baseNight = vec3(0.022, 0.036, 0.068);
        vec3 sil = (baseGold * uGolden + baseDay * uDay + baseNight * uNight) * shade;

        // Directional aerial haze color matching horizon sky glow
        vec3 rd = normalize(vW - cameraPosition);
        float sunAmt = pow(max(dot(rd, uSunDir), 1e-4), 3.6);
        vec3 hazeCol = mix(uFogColor, uFogSunColor, clamp(sunAmt * uFogSunPower, 0.0, 0.88));
        // Soft ground mist softens lower bases while letting rooflines step cleanly
        float lowMist = (1.0 - smoothstep(0.0, 0.55, hf)) * 0.18;
        float mixAmt = clamp(haze + lowMist, 0.0, 0.94);

        vec3 col = mix(sil, hazeCol, mixAmt);
        // Subtle warm golden top-edge wrap on silhouettes facing the sunset
        col += uSunColor * smoothstep(0.72, 1.0, hf) * (1.0 - haze) * uGolden * 0.10;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )

  const mesh = new THREE.Mesh(merged, mat)
  mesh.castShadow = false
  mesh.receiveShadow = false
  mesh.name = 'distantHorizonSilhouettes'
  scene.add(mesh)
  return { mesh, mat }
}

// ------------------------------------------------------------------ Smart Apartment Windows Shader
function createWindowMaterial(U, scene, tracker) {
  return tracker.mat(
    new THREE.ShaderMaterial({
      fog: false,
      uniforms: {
        uRealTime: U.uRealTime,
        uWindowGlow: U.uWindowGlow,
        uSunDir: U.uSunDir,
        uSunColor: U.uSunColor,
        uDay: U.uDay,
        uGolden: U.uGolden,
        uNight: U.uNight,
        uFogColor: { value: scene.fog.color },
        uFogSunColor: U.uFogSunColor,
        uFogSunPower: U.uFogSunPower,
        uFogDensity: { value: scene.fog.density },
      },
      vertexShader: `
      attribute vec4 aWin; // x: seed, y: tintIdx, z: decorSeed, w: switchPhase
      varying vec2 vUv;
      varying vec4 vWin;
      varying vec3 vWPos;
      varying vec3 vWNorm;
      void main() {
        vUv = uv;
        vWin = aWin;
        vec4 wp = instanceMatrix * vec4(position, 1.0);
        vWPos = (modelMatrix * wp).xyz;
        vWNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWPos, 1.0);
      }`,
      fragmentShader: `
      uniform float uRealTime, uWindowGlow, uDay, uGolden, uNight, uFogDensity, uFogSunPower;
      uniform vec3 uSunDir, uSunColor, uFogColor, uFogSunColor;
      varying vec2 vUv;
      varying vec4 vWin;
      varying vec3 vWPos, vWNorm;

      float h1(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453123); }

      void main() {
        vec3 V = normalize(cameraPosition - vWPos);
        vec3 N = normalize(vWNorm);

        // White-painted window frame, mullions, and exterior sill
        float bx = min(vUv.x, 1.0 - vUv.x);
        float by = min(vUv.y, 1.0 - vUv.y);
        float sill = 1.0 - smoothstep(0.055, 0.075, vUv.y);
        float frame = 1.0 - smoothstep(0.052, 0.072, min(bx, by));
        float mullionV = 1.0 - smoothstep(0.020, 0.034, abs(vUv.x - 0.5));
        float mullionH = (1.0 - smoothstep(0.020, 0.034, abs(vUv.y - 0.72))) * step(0.5, vUv.x);
        float isFrame = clamp(max(max(frame, sill), max(mullionV, mullionH)), 0.0, 1.0);

        // Lit probability (~38% night, ~20% golden, ~1% day) with occasional deterministic toggling
        float slot = floor(uRealTime * 0.055 + vWin.w * 20.0);
        float toggle = h1(vWin.x * 113.0 + slot * 17.3);
        float effectiveSeed = vWin.x;
        if (vWin.x > 0.30 && vWin.x < 0.42) {
          effectiveSeed = mix(0.16, 0.78, step(0.55, toggle));
        }
        float litThreshold = mix(0.015, 0.38, clamp(uWindowGlow * 1.15, 0.0, 1.0));
        float isLit = smoothstep(litThreshold + 0.03, litThreshold - 0.03, effectiveSeed) * smoothstep(0.04, 0.24, uWindowGlow);

        // Interior room light color (warm tungsten, cozy amber, cool kitchen white, flickering TV blue)
        vec3 roomCol;
        if (vWin.y < 0.48) roomCol = vec3(1.25, 0.65, 0.22);
        else if (vWin.y < 0.78) roomCol = vec3(1.18, 0.84, 0.46);
        else if (vWin.y < 0.92) roomCol = vec3(0.78, 0.90, 1.08);
        else {
          float tv = 0.74 + 0.26 * sin(uRealTime * 7.2 + vWin.x * 40.0) * sin(uRealTime * 3.1);
          roomCol = vec3(0.42, 0.68, 1.15) * tv;
        }

        // ---- Rich procedural interior details: curtains, chandelier silhouette, potted flowers on sill ----
        float shade = 0.58 + 0.48 * vUv.y; // warmer/brighter near ceiling
        float dSeed = vWin.z;
        float plantSeed = h1(vWin.x * 71.3 + vWin.z * 29.1);
        float lampSeed = h1(vWin.x * 37.9 + vWin.y * 53.3);

        // 1. Curtains / tulle / Venetian blinds
        float curtDark = 0.0;
        if (dSeed < 0.42) {
          // Draped side curtains with soft tie-back curve & fabric folds
          float pinch = 0.06 * sin(vUv.y * 3.14159);
          float leftEdge = 0.27 - pinch;
          float rightEdge = 0.73 + pinch;
          float cL = smoothstep(leftEdge + 0.04, leftEdge - 0.05, vUv.x);
          float cR = smoothstep(rightEdge - 0.04, rightEdge + 0.05, vUv.x);
          float folds = 0.75 + 0.25 * sin(vUv.x * 62.0);
          curtDark = clamp(cL + cR, 0.0, 1.0) * (0.58 + 0.16 * folds);
        } else if (dSeed < 0.68) {
          // Partially drawn horizontal blinds from top
          float blind = smoothstep(0.54, 0.58, vUv.y) * (0.48 + 0.14 * sin(vUv.y * 74.0));
          curtDark = blind;
        } else if (dSeed < 0.88) {
          // Translucent pleated sheer tulle across window
          shade *= 0.82 + 0.10 * sin(vUv.x * 44.0);
        }
        shade *= (1.0 - curtDark);

        // 2. Chandelier / ceiling lamp silhouette near top center (on ~58% of rooms)
        float chanGlow = 0.0;
        if (lampSeed < 0.58) {
          vec2 cp = vUv - vec2(0.50, 0.84);
          // Warm radial glow around chandelier
          chanGlow = exp(-dot(cp, cp) * 18.0) * 0.65;
          // Thin ceiling rod + curved lamp shade / arms silhouette
          float rod = (1.0 - smoothstep(0.012, 0.022, abs(vUv.x - 0.50))) * step(0.84, vUv.y);
          float dome = (1.0 - smoothstep(0.065, 0.085, length(vec2(cp.x * 0.75, cp.y * 1.45)))) * step(cp.y, 0.02);
          float arms = (1.0 - smoothstep(0.012, 0.024, abs(cp.y + 0.02 - cp.x * cp.x * 1.4))) * step(abs(cp.x), 0.15);
          float chanMask = clamp(max(rod, max(dome, arms)), 0.0, 1.0);
          shade *= (1.0 - chanMask * 0.78);
        }

        // 3. Potted flowers / houseplants on windowsill (on ~48% of windows!)
        float flowerSil = 0.0;
        if (plantSeed < 0.48) {
          float px1 = 0.24 + 0.14 * h1(plantSeed * 91.0);
          // Pot silhouette (trapezoid near sill y: 0.06..0.15)
          float pot = (1.0 - smoothstep(0.045, 0.060, abs(vUv.x - px1))) * step(0.06, vUv.y) * step(vUv.y, 0.155);
          // Leafy foliage crown above pot (y: 0.15..0.28)
          vec2 lp1 = vec2((vUv.x - px1) * 1.15, (vUv.y - 0.205) * 1.35);
          float leaves = 1.0 - smoothstep(0.075, 0.105, length(lp1) + 0.025 * sin(atan(lp1.y, lp1.x + 1e-5) * 5.0));
          flowerSil = max(pot, leaves * step(0.13, vUv.y));
          // Second smaller pot on the right pane
          if (plantSeed < 0.26) {
            float px2 = 0.70 + 0.10 * h1(plantSeed * 43.0);
            float pot2 = (1.0 - smoothstep(0.036, 0.050, abs(vUv.x - px2))) * step(0.06, vUv.y) * step(vUv.y, 0.14);
            vec2 lp2 = vec2((vUv.x - px2) * 1.25, (vUv.y - 0.185) * 1.5);
            float l2 = 1.0 - smoothstep(0.060, 0.085, length(lp2) + 0.02 * cos(atan(lp2.y, lp2.x + 1e-5) * 4.0));
            flowerSil = max(flowerSil, max(pot2, l2 * step(0.12, vUv.y)));
          }
          shade *= (1.0 - flowerSil * 0.82);
        }

        float lumVar = 0.68 + 0.72 * h1(vWin.x * 53.7 + 1.9);
        vec3 litGlass = roomCol * (shade + chanGlow) * lumVar * (0.72 + 0.82 * uWindowGlow);

        // Dark reflective glass when unlit (sky reflection + faint silhouette of curtains/plants behind glass)
        vec3 R = reflect(-V, N);
        float fres = pow(max(1.0 - clamp(dot(N, V), 0.0, 1.0), 1e-4), 3.0);
        vec3 skyRef = mix(vec3(0.04, 0.07, 0.14), vec3(0.42, 0.56, 0.74), uDay);
        skyRef = mix(skyRef, vec3(0.24, 0.26, 0.34), uGolden * 0.80);
        float sunSpec = pow(max(dot(R, uSunDir), 1e-4), 30.0) * (1.0 - uNight);
        vec3 interiorHint = vec3(0.05, 0.06, 0.08) * (1.0 - curtDark * 0.5) * (1.0 - flowerSil * 0.6) * (0.4 + 0.9 * uDay);
        vec3 darkGlass = vec3(0.015, 0.022, 0.036) + interiorHint + skyRef * (0.22 + 0.72 * fres) + uSunColor * sunSpec * 0.85;

        vec3 glassCol = mix(darkGlass, litGlass, isLit);

        // Window frames & sills: whitish/bright concrete-white in daytime, crisp dark grey with warm backlit edge at sunset
        float ndl = max(dot(N, uSunDir), 0.0);
        vec3 dayFrame = vec3(0.84, 0.86, 0.89) * (0.42 + 0.65 * ndl);
        vec3 goldFrame = vec3(0.24, 0.26, 0.30) * (0.12 + 0.55 * ndl)
                       + uSunColor * pow(max(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 1e-4), 2.5) * 0.22;
        vec3 nightFrame = vec3(0.05, 0.07, 0.11);
        vec3 frameCol = dayFrame * uDay + goldFrame * uGolden + nightFrame * uNight;
        // Slight warm spill on inner frame edges when room is lit
        frameCol += roomCol * isLit * 0.14 * (1.0 - sill);

        vec3 col = mix(glassCol, frameCol, isFrame);

        // Linear pre-tonemap atmospheric fog matching rest of scene
        vec3 av = vWPos - cameraPosition;
        float ad = length(av);
        float effD = max(ad - 12.0, 0.0);
        vec3 aDir = av / max(ad, 1e-4);
        float sAmt = pow(max(dot(aDir, uSunDir), 1e-4), 4.5);
        float hFade = exp(-max(vWPos.y + 7.0, 0.0) * 0.014);
        float fAmt = 1.0 - exp(-effD * effD * uFogDensity * uFogDensity * mix(0.55, 1.25, hFade));
        vec3 fCol = mix(uFogColor, uFogSunColor, clamp(sAmt * uFogSunPower, 0.0, 0.90));
        col = mix(col, fCol, clamp(fAmt, 0.0, 0.96));

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
}

// ------------------------------------------------------------------ Helpers
function boxGeo(w, h, d, x, y, z, colHex = null, rotY = 0, rotX = 0, rotZ = 0) {
  const g = new THREE.BoxGeometry(w, h, d)
  if (rotX) g.rotateX(rotX)
  if (rotZ) g.rotateZ(rotZ)
  if (rotY) g.rotateY(rotY)
  g.translate(x, y, z)
  if (colHex !== null) tintGeo(g, colHex)
  return g
}

/** Box with clean world-space scaled planar UVs on every face (fixes stretched brick UVs!). */
function worldUVBox(w, h, d, x, y, z, tileSize = 1.65) {
  const g = new THREE.BoxGeometry(w, h, d)
  const pos = g.attributes.position
  const nor = g.attributes.normal
  const uv = g.attributes.uv
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nor.getX(i))
    const ay = Math.abs(nor.getY(i))
    const px = pos.getX(i),
      py = pos.getY(i),
      pz = pos.getZ(i)
    if (ax > 0.5) {
      uv.setXY(i, (pz + d * 0.5) / tileSize, (py + h * 0.5) / tileSize)
    } else if (ay > 0.5) {
      uv.setXY(i, (px + w * 0.5) / tileSize, (pz + d * 0.5) / tileSize)
    } else {
      uv.setXY(i, (px + w * 0.5) / tileSize, (py + h * 0.5) / tileSize)
    }
  }
  g.translate(x, y, z)
  return g
}

function cylGeo(rTop, rBot, h, segs, x, y, z, colHex = null, rotX = 0, rotZ = 0) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs)
  if (rotX) g.rotateX(rotX)
  if (rotZ) g.rotateZ(rotZ)
  g.translate(x, y, z)
  if (colHex !== null) tintGeo(g, colHex)
  return g
}

// ------------------------------------------------------------------ Main Builder
export function createBuildingsAndProps(scene, mats, U, tracker, quality = 'high') {
  const r = rng(707)
  const group = new THREE.Group()
  group.name = 'buildingsAndProps'
  scene.add(group)

  // Merge buckets for far panel buildings (castShadow = false per spec)
  const bldgConcreteGeos = []
  const bldgDarkGeos = []
  const bldgMetalGeos = []
  const bldgSnowGeos = []

  // Instanced building details
  const winMatrices = []
  const winData = []
  const balcOpenMats = [] // Open balconies with iron railings
  const balcGlazedMats = [] // Solid-parapet + glazed loggias
  const laundryMats = [] // Clotheslines with hanging winter laundry on select balconies
  const porchLampPos = []
  const steamOrigins = [] // { pos: Vector3, isBasement: boolean }

  // Panel apartment blocks: light beige & grey concrete so daytime facades look bright & crisp
  const BLOCKS = [
    // Center-right 9-story hero facade (warm light beige-grey concrete)
    { x: 16.0, z: -59.0, w: 38.0, d: 13.0, floors: 9, rot: 0.0, tint: 0xd9d3c9, entrances: 3 },
    // Far-left 12-story (cool light grey panel concrete)
    { x: -45.0, z: -63.0, w: 36.0, d: 13.5, floors: 12, rot: 0.14, tint: 0xcfd4dc, entrances: 3 },
    // Right courtyard wing (12-story warm beige concrete)
    {
      x: 47.0,
      z: -36.0,
      w: 36.0,
      d: 13.0,
      floors: 12,
      rot: -Math.PI * 0.5 + 0.06,
      tint: 0xdcd4c6,
      entrances: 2,
    },
    // Left courtyard wing (9-story grey-beige concrete)
    {
      x: -45.0,
      z: -28.0,
      w: 34.0,
      d: 13.0,
      floors: 9,
      rot: Math.PI * 0.5 - 0.05,
      tint: 0xd2d6dc,
      entrances: 2,
    },
    // Deeper 9-story block behind right gap
    { x: 40.0, z: -86.0, w: 36.0, d: 13.0, floors: 9, rot: -0.08, tint: 0xc4cad2, entrances: 0 },
    // Far-left background 12-story
    { x: -72.0, z: -88.0, w: 32.0, d: 13.0, floors: 12, rot: 0.12, tint: 0xc2c8d2, entrances: 0 },
  ]

  const _bm = new THREE.Matrix4()
  const _lm = new THREE.Matrix4()
  const _v = new THREE.Vector3()

  for (let bIdx = 0; bIdx < BLOCKS.length; bIdx++) {
    const b = BLOCKS[bIdx]
    const floorH = 2.85
    const plinthH = 1.4
    const H = plinthH + b.floors * floorH
    const baseY = yardHeight(b.x, b.z) - 0.35
    const bMat = place(b.x, baseY, b.z, b.rot)

    const addB = (arr, g) => {
      g.applyMatrix4(bMat)
      arr.push(g)
    }

    // Main panel volume with 3m x 2.85m world-scaled panel seam UVs
    const body = new THREE.BoxGeometry(b.w, H, b.d)
    body.translate(0, H * 0.5, 0)
    const buv = body.attributes.uv
    const bpos = body.attributes.position
    const bnor = body.attributes.normal
    for (let i = 0; i < bpos.count; i++) {
      const nx = Math.abs(bnor.getX(i))
      const u = nx > 0.5 ? bpos.getZ(i) : bpos.getX(i)
      buv.setXY(i, u / 12.0, bpos.getY(i) / 11.4)
    }
    tintGeo(body, b.tint)
    addB(bldgConcreteGeos, body)

    // Recessed plinth foundation
    addB(bldgDarkGeos, boxGeo(b.w + 0.18, plinthH, b.d + 0.18, 0, plinthH * 0.5, 0, 0x5c626c))

    // Roof parapet + snow lip
    const paraH = 1.05
    const pt = 0.42
    addB(
      bldgConcreteGeos,
      boxGeo(b.w + 0.3, paraH, pt, 0, H + paraH * 0.5, b.d * 0.5 - pt * 0.5 + 0.1, b.tint),
    )
    addB(
      bldgConcreteGeos,
      boxGeo(b.w + 0.3, paraH, pt, 0, H + paraH * 0.5, -b.d * 0.5 + pt * 0.5 - 0.1, b.tint),
    )
    addB(
      bldgConcreteGeos,
      boxGeo(pt, paraH, b.d, -b.w * 0.5 + pt * 0.5 - 0.1, H + paraH * 0.5, 0, b.tint),
    )
    addB(
      bldgConcreteGeos,
      boxGeo(pt, paraH, b.d, b.w * 0.5 - pt * 0.5 + 0.1, H + paraH * 0.5, 0, b.tint),
    )
    addB(bldgDarkGeos, boxGeo(b.w - 0.4, 0.18, b.d - 0.4, 0, H + 0.08, 0, 0x2a2e36))
    addB(bldgSnowGeos, boxGeo(b.w + 0.25, 0.24, 0.48, 0, H + paraH + 0.1, b.d * 0.5 - 0.12))

    // Elevator rooms, roof ventilation stacks (emitting frosty steam!), and roof TV antennas
    const numCabins = Math.max(2, b.entrances || 2)
    for (let c = 0; c < numCabins; c++) {
      const cx = -b.w * 0.32 + (c / Math.max(1, numCabins - 1)) * (b.w * 0.64)
      addB(bldgConcreteGeos, boxGeo(4.2, 3.2, 3.8, cx, H + 1.6, -0.8, 0xbec2c8))
      addB(bldgSnowGeos, boxGeo(4.4, 0.26, 4.0, cx, H + 3.28, -0.8))
      const vx = cx + 3.1
      addB(bldgConcreteGeos, boxGeo(1.15, 1.9, 1.15, vx, H + 0.95, 1.8, 0xb4b8be))
      addB(bldgDarkGeos, boxGeo(1.35, 0.16, 1.35, vx, H + 1.98, 1.8, 0x454a54)) // vent hood
      if (b.z > -72 && c < 3) {
        _v.set(vx, H + 2.05, 1.8).applyMatrix4(bMat)
        steamOrigins.push({ pos: _v.clone(), isBasement: false })
      }
      // Roof antenna mast
      const ax = cx - 2.6
      addB(bldgMetalGeos, cylGeo(0.035, 0.055, 5.2, 5, ax, H + 2.6, 2.2))
      addB(bldgMetalGeos, boxGeo(1.6, 0.04, 0.04, ax, H + 4.4, 2.2))
      addB(bldgMetalGeos, boxGeo(1.1, 0.04, 0.04, ax, H + 4.9, 2.2))
      addB(bldgMetalGeos, boxGeo(0.04, 0.04, 1.4, ax, H + 3.9, 2.2))
    }

    // Drainpipes
    for (const dx of [-b.w * 0.48, 0, b.w * 0.48]) {
      addB(bldgMetalGeos, cylGeo(0.09, 0.09, H - 0.6, 6, dx, H * 0.5 + 0.2, b.d * 0.5 + 0.14))
    }

    // Entrances (подъезды) + basement ventilation windows steaming beside entrances!
    if (b.entrances > 0) {
      for (let e = 0; e < b.entrances; e++) {
        const ex = -b.w * 0.34 + (e / Math.max(1, b.entrances - 1)) * (b.w * 0.68)
        const ez = b.d * 0.5
        addB(bldgConcreteGeos, boxGeo(0.24, 2.8, 1.7, ex - 1.35, 1.4, ez + 0.85, 0xbec3ca))
        addB(bldgConcreteGeos, boxGeo(0.24, 2.8, 1.7, ex + 1.35, 1.4, ez + 0.85, 0xbec3ca))
        addB(bldgConcreteGeos, boxGeo(3.1, 0.24, 2.0, ex, 2.9, ez + 0.95, 0xc8ccd2))
        addB(bldgSnowGeos, boxGeo(3.0, 0.28, 1.9, ex, 3.12, ez + 0.95))
        addB(bldgDarkGeos, boxGeo(1.6, 2.3, 0.16, ex, 1.3, ez + 0.08, 0x262d34))
        addB(bldgConcreteGeos, boxGeo(2.8, 0.36, 1.6, ex, 0.2, ez + 0.8, 0x9aa0a8))
        _v.set(ex, 2.68, ez + 1.15).applyMatrix4(bMat)
        porchLampPos.push(_v.clone())

        // Basement grated vent window right next to entrance plinth (steams in winter frost!)
        const bx = ex + 2.45
        if (Math.abs(bx) < b.w * 0.45) {
          addB(bldgDarkGeos, boxGeo(1.05, 0.62, 0.18, bx, 0.82, ez + 0.1, 0x161920))
          addB(bldgMetalGeos, boxGeo(1.05, 0.04, 0.04, bx, 0.68, ez + 0.18))
          addB(bldgMetalGeos, boxGeo(1.05, 0.04, 0.04, bx, 0.94, ez + 0.18))
          // Emit warm basement steam from visible front courtyard entrances
          if (bIdx === 0 || (bIdx === 1 && e === 2)) {
            _v.set(bx, 0.92, ez + 0.38).applyMatrix4(bMat)
            steamOrigins.push({ pos: _v.clone(), isBasement: true })
          }
        }
      }
    }

    // Windows & balconies (open with railings, glazed, plus clotheslines with laundry!)
    const bays = Math.floor((b.w - 3.0) / 3.15)
    const startX = -((bays - 1) * 3.15) * 0.5
    for (let fl = 0; fl < b.floors; fl++) {
      const fy = plinthH + fl * floorH + 1.55
      for (let bay = 0; bay < bays; bay++) {
        const bx = startX + bay * 3.15
        if (fl === 0 && b.entrances > 0) {
          let blocked = false
          for (let e = 0; e < b.entrances; e++) {
            const ex = -b.w * 0.34 + (e / Math.max(1, b.entrances - 1)) * (b.w * 0.68)
            if (Math.abs(bx - ex) < 1.8) {
              blocked = true
              break
            }
          }
          if (blocked) continue
        }
        _lm.copy(place(bx, fy, b.d * 0.5 + 0.06, 0, 1.72, 1.52, 1))
        _bm.multiplyMatrices(bMat, _lm)
        winMatrices.push(_bm.clone())
        winData.push(r(), r(), r(), r())

        if (fl >= 1 && (bay % 3 === 1 || (b.floors === 12 && bay % 3 === 2))) {
          const isGlazed = r() < 0.54
          _lm.copy(place(bx, fy - 0.85, b.d * 0.5 + 0.62, 0, 1, 1, 1))
          _bm.multiplyMatrices(bMat, _lm)
          if (isGlazed) {
            balcGlazedMats.push(_bm.clone())
          } else {
            balcOpenMats.push(_bm.clone())
            // Clothesline with winter laundry on ~22% of open balconies on visible facades
            if ((bIdx === 0 || bIdx === 1) && fl >= 2 && fl <= 7 && r() < 0.24) {
              _lm.copy(place(bx, fy + 0.22, b.d * 0.5 + 0.82, 0, 1, 1, 1))
              _bm.multiplyMatrices(bMat, _lm)
              laundryMats.push(_bm.clone())
            }
          }
        }
      }
      // Side gable windows
      for (const side of [-1, 1]) {
        _lm.copy(
          place(
            side * (b.w * 0.5 + 0.06),
            fy,
            0,
            side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
            1.55,
            1.55,
            1,
          ),
        )
        _bm.multiplyMatrices(bMat, _lm)
        winMatrices.push(_bm.clone())
        winData.push(r(), r(), r(), r())
      }
    }
  }

  const addMerged = (geos, mat, cast = false, receive = true, name = '') => {
    const g = safeMerge(geos)
    if (!g) return null
    tracker.geo(g)
    const m = new THREE.Mesh(g, mat)
    m.castShadow = cast
    m.receiveShadow = receive
    m.name = name
    group.add(m)
    return m
  }
  addMerged(bldgConcreteGeos, mats.concrete, false, true, 'panelBlocksConcrete')
  addMerged(bldgDarkGeos, mats.darkConcrete, false, true, 'panelBlocksDark')
  addMerged(bldgMetalGeos, mats.darkIron, false, true, 'panelBlocksMetal')
  addMerged(bldgSnowGeos, mats.snowCap, false, true, 'panelBlocksSnow')

  // Instanced smart windows (1 draw call)
  const winGeo = tracker.geo(new THREE.PlaneGeometry(1, 1))
  winGeo.setAttribute('aWin', new THREE.InstancedBufferAttribute(new Float32Array(winData), 4))
  const winMat = createWindowMaterial(U, scene, tracker)
  const winMesh = new THREE.InstancedMesh(winGeo, winMat, winMatrices.length)
  for (let i = 0; i < winMatrices.length; i++) winMesh.setMatrixAt(i, winMatrices[i])
  winMesh.instanceMatrix.needsUpdate = true
  winMesh.castShadow = false
  winMesh.receiveShadow = false
  winMesh.computeBoundingSphere()
  winMesh.name = 'buildingWindows'
  tracker.mesh(winMesh)
  group.add(winMesh)

  // Instanced open balconies with real iron railings (slab + top rail + vertical balusters + snow lip)
  const openBalcGeos = [
    boxGeo(2.86, 0.16, 1.24, 0, -0.45, 0, 0xbec3ca), // concrete deck slab
    boxGeo(2.86, 0.055, 0.075, 0, 0.56, 0.56, 0x454c56), // top handrail
    boxGeo(2.86, 0.045, 0.05, 0, -0.28, 0.56, 0x454c56), // bottom rail
    boxGeo(0.05, 0.055, 1.2, -1.4, 0.56, 0, 0x454c56), // left handrail
    boxGeo(0.05, 0.055, 1.2, 1.4, 0.56, 0, 0x454c56), // right handrail
    boxGeo(2.84, 0.1, 0.16, 0, 0.63, 0.55, 0xedf2fa), // snow sitting on railing
  ]
  // Vertical iron railing pickets along front & sides (fewer on low to meet 150k tri budget)
  const picketStep = quality === 'high' ? 0.345 : 0.69
  for (let bx = -1.38; bx <= 1.39; bx += picketStep) {
    openBalcGeos.push(boxGeo(0.032, 0.96, 0.032, bx, 0.08, 0.56, 0x3a414b))
  }
  const sideStep = quality === 'high' ? 0.35 : 0.7
  for (const side of [-1.4, 1.4]) {
    for (let bz = -0.35; bz <= 0.36; bz += sideStep) {
      openBalcGeos.push(boxGeo(0.032, 0.96, 0.032, side, 0.08, bz, 0x3a414b))
    }
  }
  const openBalcGeo = tracker.geo(safeMerge(openBalcGeos))
  const openBalcMesh = new THREE.InstancedMesh(openBalcGeo, mats.concrete, balcOpenMats.length)
  for (let i = 0; i < balcOpenMats.length; i++) openBalcMesh.setMatrixAt(i, balcOpenMats[i])
  openBalcMesh.instanceMatrix.needsUpdate = true
  openBalcMesh.castShadow = false
  openBalcMesh.receiveShadow = true
  openBalcMesh.computeBoundingSphere()
  tracker.mesh(openBalcMesh)
  group.add(openBalcMesh)

  // Instanced glazed balconies / loggias (solid screen + whitish frame + reflective glass panes)
  const glazedBalcGeo = tracker.geo(
    safeMerge([
      boxGeo(2.86, 0.16, 1.24, 0, -0.45, 0, 0xbec3ca),
      boxGeo(2.86, 0.98, 0.12, 0, 0.06, 0.56, 0xd0d4dc),
      boxGeo(0.12, 0.98, 1.2, -1.37, 0.06, 0, 0xc4c9d1),
      boxGeo(0.12, 0.98, 1.2, 1.37, 0.06, 0, 0xc4c9d1),
      boxGeo(2.84, 0.11, 0.18, 0, 0.59, 0.55, 0xedf2fa),
      // Glazing mullions & upper header
      boxGeo(0.075, 1.3, 0.08, -1.36, 1.18, 0.55, 0xe8ecf2),
      boxGeo(0.075, 1.3, 0.08, -0.46, 1.18, 0.55, 0xe8ecf2),
      boxGeo(0.075, 1.3, 0.08, 0.46, 1.18, 0.55, 0xe8ecf2),
      boxGeo(0.075, 1.3, 0.08, 1.36, 1.18, 0.55, 0xe8ecf2),
      boxGeo(2.84, 0.08, 0.09, 0, 1.82, 0.55, 0xe8ecf2),
    ]),
  )
  const glazedBalcMesh = new THREE.InstancedMesh(
    glazedBalcGeo,
    mats.concrete,
    balcGlazedMats.length,
  )
  for (let i = 0; i < balcGlazedMats.length; i++) glazedBalcMesh.setMatrixAt(i, balcGlazedMats[i])
  glazedBalcMesh.instanceMatrix.needsUpdate = true
  glazedBalcMesh.castShadow = false
  glazedBalcMesh.receiveShadow = true
  glazedBalcMesh.computeBoundingSphere()
  tracker.mesh(glazedBalcMesh)
  group.add(glazedBalcMesh)

  // Reflective glazing sheets on glazed balconies
  const glazePaneGeo = tracker.geo(boxGeo(2.74, 1.26, 0.04, 0, 1.18, 0.54, 0x7088a0))
  const glazePaneMat = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: 0xa2b6ca,
      vertexColors: true,
      roughness: 0.22,
      metalness: 0.3,
      envMapIntensity: 1.5,
    }),
  )
  applyAtmosphericFog(glazePaneMat, U)
  const glazePaneMesh = new THREE.InstancedMesh(glazePaneGeo, glazePaneMat, balcGlazedMats.length)
  for (let i = 0; i < balcGlazedMats.length; i++) glazePaneMesh.setMatrixAt(i, balcGlazedMats[i])
  glazePaneMesh.instanceMatrix.needsUpdate = true
  glazePaneMesh.castShadow = false
  glazePaneMesh.receiveShadow = false
  glazePaneMesh.computeBoundingSphere()
  tracker.mesh(glazePaneMesh)
  group.add(glazePaneMesh)

  // Instanced balcony clotheslines with hanging laundry (sheets & towels!)
  if (laundryMats.length > 0) {
    const lnGeos = [
      // Brackets + two taut clotheslines
      boxGeo(0.04, 0.04, 0.55, -1.32, 0.42, -0.05, 0x3b424c),
      boxGeo(0.04, 0.04, 0.55, 1.32, 0.42, -0.05, 0x3b424c),
      boxGeo(2.64, 0.015, 0.015, 0, 0.4, 0.14, 0x262a30),
      boxGeo(2.64, 0.015, 0.015, 0, 0.42, -0.02, 0x262a30),
      // Hanging laundry pieces (sheet, striped towel, shirt)
      boxGeo(0.76, 0.86, 0.035, -0.68, -0.03, 0.14, 0xdce4ee, 0, 0.06, 0.04),
      boxGeo(0.42, 0.62, 0.035, 0.04, 0.09, 0.14, 0x9c4e4a, 0, -0.05, 0.06),
      boxGeo(0.54, 0.72, 0.035, 0.66, 0.04, 0.13, 0x567594, 0, 0.08, 0.05),
      boxGeo(0.48, 0.58, 0.035, -0.22, 0.12, -0.02, 0xd8cdb8, 0, -0.04, 0.04),
    ]
    const laundryGeo = tracker.geo(safeMerge(lnGeos))
    const laundryMat = tracker.mat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.0,
      }),
    )
    applyAtmosphericFog(laundryMat, U)
    applyBacklitRim(laundryMat, U, 0.35)
    const laundryMesh = new THREE.InstancedMesh(laundryGeo, laundryMat, laundryMats.length)
    for (let i = 0; i < laundryMats.length; i++) laundryMesh.setMatrixAt(i, laundryMats[i])
    laundryMesh.instanceMatrix.needsUpdate = true
    laundryMesh.castShadow = false
    laundryMesh.receiveShadow = false
    laundryMesh.computeBoundingSphere()
    tracker.mesh(laundryMesh)
    group.add(laundryMesh)
  }

  // ------------------------------------------------------------------ Distant Horizon Silhouettes (3 aerial layers)
  buildDistantHorizonLayers(scene, U, tracker)

  // ------------------------------------------------------------------ Distant CHP / ТЭЦ + Huge Billowing Smoke
  const chpSpecs = [
    {
      x: -44.0,
      z: -188.0,
      baseY: -12.5,
      topY: 9.2,
      rBot: 2.05,
      rTop: 1.3,
      drift: [155, 16],
      hPlume: 56,
      spread: 21.0,
      order: 5,
    },
    {
      x: -56.5,
      z: -210.0,
      baseY: -13.0,
      topY: 12.2,
      rBot: 2.35,
      rTop: 1.45,
      drift: [182, 20],
      hPlume: 68,
      spread: 25.0,
      order: 4,
    },
    {
      x: -69.5,
      z: -232.0,
      baseY: -13.5,
      topY: 10.4,
      rBot: 2.1,
      rTop: 1.32,
      drift: [168, 18],
      hPlume: 62,
      spread: 23.0,
      order: 3,
    },
  ]
  const chpStackGeos = []
  const chpBaseGeos = []
  const beaconPos = []

  for (const st of chpSpecs) {
    const h = st.topY - st.baseY
    const cyl = new THREE.CylinderGeometry(st.rTop, st.rBot, h, 16, 1, false)
    cyl.translate(st.x, st.baseY + h * 0.5, st.z)
    chpStackGeos.push(cyl)
    chpBaseGeos.push(
      cylGeo(st.rTop * 1.18, st.rTop * 1.18, 0.7, 12, st.x, st.topY - 0.5, st.z, 0x26282e),
    )
    beaconPos.push(new THREE.Vector3(st.x + st.rTop + 0.15, st.topY - 1.2, st.z))
    beaconPos.push(new THREE.Vector3(st.x - st.rTop - 0.15, st.topY - 1.2, st.z))
  }
  chpBaseGeos.push(boxGeo(52, 13, 22, -57, -7.5, -210, 0x2a2e38))
  chpBaseGeos.push(boxGeo(28, 9, 16, -32, -9.0, -194, 0x30343e))
  chpBaseGeos.push(boxGeo(36, 10, 15, -82, -9.0, -226, 0x282c36))

  addMerged(chpStackGeos, mats.stackMat, false, false, 'chpStacks')
  addMerged(chpBaseGeos, mats.darkConcrete, false, false, 'chpPlantBase')

  const beaconMat = tracker.mat(new THREE.MeshBasicMaterial({ color: 0xff3b22, fog: false }))
  const beaconGeo = tracker.geo(new THREE.SphereGeometry(0.34, 6, 6))
  const beaconMesh = new THREE.InstancedMesh(beaconGeo, beaconMat, beaconPos.length)
  for (let i = 0; i < beaconPos.length; i++)
    beaconMesh.setMatrixAt(i, place(beaconPos[i].x, beaconPos[i].y, beaconPos[i].z))
  beaconMesh.instanceMatrix.needsUpdate = true
  beaconMesh.computeBoundingSphere()
  tracker.mesh(beaconMesh)
  group.add(beaconMesh)

  // Volumetric raymarched smoke on high; dense cauliflower sprite plumes on low (no raymarch!)
  const smokePlumes = []
  let lowSmokeMesh = null
  let lowSmokeSeeds = null

  if (quality === 'high') {
    const noise3 = createNoise3D(tracker)
    for (const st of chpSpecs) {
      smokePlumes.push(
        createVolumetricPlume(noise3, U, scene, tracker, {
          origin: new THREE.Vector3(st.x, st.topY - 0.3, st.z),
          height: st.hPlume,
          r0: st.rTop * 1.15,
          spread: st.spread,
          drift: st.drift,
          rise: 5.2,
          density: 3.45,
          scale: 0.064,
          steps: 60,
          renderOrder: st.order,
        }),
      )
    }
  } else {
    // Crisp multi-lobed billowing cloud-puff texture for low-mode dense CHP plumes
    const smokePuffTex = canvasTex(
      256,
      256,
      (ctx, w, h) => {
        const sr = rng(913)
        ctx.clearRect(0, 0, w, h)
        // Dense clustered cauliflower lobes (crisp ragged edge, thick opaque center)
        for (let i = 0; i < 22; i++) {
          const a = sr() * Math.PI * 2
          const dist = (i < 6 ? 0.08 : 0.24) * w * sr()
          const cx = w * 0.5 + Math.cos(a) * dist
          const cy = h * 0.5 + Math.sin(a) * dist
          const rad = w * (0.14 + sr() * 0.14)
          const gr = ctx.createRadialGradient(cx, cy, rad * 0.15, cx, cy, rad)
          gr.addColorStop(0.0, 'rgba(255,255,255,0.62)')
          gr.addColorStop(0.68, 'rgba(240,244,250,0.44)')
          gr.addColorStop(0.92, 'rgba(220,226,236,0.12)')
          gr.addColorStop(1.0, 'rgba(220,226,236,0.0)')
          ctx.fillStyle = gr
          ctx.beginPath()
          ctx.arc(cx, cy, rad, 0, Math.PI * 2)
          ctx.fill()
        }
      },
      { srgb: true, repeat: null, aniso: 2, tracker },
    )

    const puffsPerStack = 48
    const totalPuffs = puffsPerStack * chpSpecs.length
    const pGeo = tracker.geo(new THREE.PlaneGeometry(1, 1))
    const pMat = tracker.mat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: {
          uMap: { value: smokePuffTex },
          uLit: { value: new THREE.Color('#ffbe62') },
          uShade: { value: new THREE.Color('#1a1e28') },
          uGolden: U.uGolden,
        },
        vertexShader: `
        attribute vec3 aSp;
        varying vec2 vUv;
        varying float vAge;
        void main() {
          vUv = uv;
          vAge = aSp.x;
          float c = cos(aSp.z), s = sin(aSp.z);
          vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * aSp.y;
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 wp = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz + right * p.x + up * p.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
        fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uLit, uShade;
        uniform float uGolden;
        varying vec2 vUv;
        varying float vAge;
        void main() {
          float texA = texture2D(uMap, vUv).a;
          // Crisp ragged puff edge rather than soft hazy fog
          float puffShape = smoothstep(0.16, 0.44, texA);
          float a = puffShape * smoothstep(0.0, 0.06, vAge) * (1.0 - smoothstep(0.68, 1.0, vAge)) * 0.92;
          if (a < 0.01) discard;
          // Heavy dark-grey center with crisp golden rim on the sun-facing lower-left edge
          float core = smoothstep(0.46, 0.14, length(vUv - 0.5)) * smoothstep(0.25, 0.72, texA);
          float sunSide = clamp((1.0 - vUv.x) * 0.65 + (1.0 - vUv.y) * 0.45, 0.0, 1.0);
          float rim = pow(max(sunSide, 1e-4), 1.6) * (1.0 - core * 0.82);
          vec3 col = mix(uShade * (0.85 + 0.35 * vAge), uLit, rim * (0.75 + 0.45 * uGolden));
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      }),
    )
    lowSmokeSeeds = []
    const spAttr = new Float32Array(totalPuffs * 3)
    pGeo.setAttribute('aSp', new THREE.InstancedBufferAttribute(spAttr, 3))
    lowSmokeMesh = new THREE.InstancedMesh(pGeo, pMat, totalPuffs)
    lowSmokeMesh.frustumCulled = false
    lowSmokeMesh.renderOrder = 4
    for (let s = 0; s < chpSpecs.length; s++) {
      for (let i = 0; i < puffsPerStack; i++) {
        lowSmokeSeeds.push({
          st: chpSpecs[s],
          phase: i / puffsPerStack,
          wob: r() * 6.28,
          wob2: (r() - 0.5) * 2.0,
          sz: 0.82 + r() * 0.42,
        })
      }
    }
    tracker.mesh(lowSmokeMesh)
    group.add(lowSmokeMesh)
  }

  // ------------------------------------------------------------------ Roof Vent & Basement Entrance Steam
  const puffsPerSteam = 8
  const ventTotal = Math.max(1, steamOrigins.length * puffsPerSteam)
  const ventGeo = tracker.geo(new THREE.PlaneGeometry(1, 1))
  const ventAttr = new Float32Array(ventTotal * 3)
  ventGeo.setAttribute('aVp', new THREE.InstancedBufferAttribute(ventAttr, 3))
  const ventMat = tracker.mat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uMap: { value: mats.textures.puffTex },
        uTint: { value: new THREE.Color('#ffd0a0') },
        uNight: U.uNight,
      },
      vertexShader: `
      attribute vec3 aVp;
      varying vec2 vUv;
      varying float vA;
      void main() {
        vUv = uv;
        vA = aVp.x;
        float c = cos(aVp.z), s = sin(aVp.z);
        vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * aVp.y;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 wp = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz + right * p.x + up * p.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
      fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uTint;
      uniform float uNight;
      varying vec2 vUv;
      varying float vA;
      void main() {
        float a = texture2D(uMap, vUv).a * vA;
        if (a < 0.006) discard;
        vec3 col = mix(uTint, vec3(0.36, 0.42, 0.56), uNight * 0.72);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
  const ventMesh = new THREE.InstancedMesh(ventGeo, ventMat, ventTotal)
  ventMesh.frustumCulled = false
  ventMesh.renderOrder = 5
  tracker.mesh(ventMesh)
  group.add(ventMesh)

  // ------------------------------------------------------------------ Near Yard Props (shadow casters!)
  const yardMetalGeos = []
  const yardWoodGeos = []
  const yardSnowGeos = []
  const yardBrickGeos = []
  const yardDarkGeos = []

  // 1. Children's playground centered around (-7.5, -34.5)
  const swX = -11.2,
    swZ = -33.2
  const swY = yardHeight(swX, swZ)
  const cTeal = 0x3f6e78
  const cOchre = 0x9c6e38
  const cRustRed = 0x86423a
  const cPole = 0x454e58

  for (const sx of [-1.75, 1.75]) {
    const legA = new THREE.CylinderGeometry(0.045, 0.048, 1, 7)
    legA.applyMatrix4(strutMatrix(swX + sx, swY - 0.1, swZ - 0.95, swX + sx, swY + 2.52, swZ, 1, 1))
    tintGeo(legA, cTeal)
    yardMetalGeos.push(legA)
    const legB = new THREE.CylinderGeometry(0.045, 0.048, 1, 7)
    legB.applyMatrix4(strutMatrix(swX + sx, swY - 0.1, swZ + 0.95, swX + sx, swY + 2.52, swZ, 1, 1))
    tintGeo(legB, cTeal)
    yardMetalGeos.push(legB)
    yardMetalGeos.push(boxGeo(0.06, 0.06, 1.1, swX + sx, swY + 1.05, swZ, cTeal))
  }
  const topBar = new THREE.CylinderGeometry(0.055, 0.055, 3.8, 8)
  topBar.rotateZ(Math.PI * 0.5)
  topBar.translate(swX, swY + 2.52, swZ)
  tintGeo(topBar, cOchre)
  yardMetalGeos.push(topBar)
  yardSnowGeos.push(boxGeo(3.6, 0.09, 0.14, swX, swY + 2.59, swZ))

  const swingPivots = []
  for (let s = 0; s < 2; s++) {
    const piv = new THREE.Group()
    piv.position.set(swX + (s === 0 ? -0.78 : 0.78), swY + 2.5, swZ)
    const seatGeos = [
      cylGeo(0.014, 0.014, 1.82, 5, -0.26, -0.91, 0, 0x707882),
      cylGeo(0.014, 0.014, 1.82, 5, 0.26, -0.91, 0, 0x707882),
      boxGeo(0.58, 0.05, 0.3, 0, -1.82, 0, cOchre),
      boxGeo(0.54, 0.07, 0.26, 0, -1.76, 0, 0xeef3fb),
    ]
    const sg = safeMerge(seatGeos)
    tracker.geo(sg)
    const sm = new THREE.Mesh(sg, mats.paintedMetal)
    sm.castShadow = quality === 'high'
    sm.receiveShadow = true
    piv.add(sm)
    group.add(piv)
    swingPivots.push({ piv, phase: s * 2.1 + 0.4 })
  }

  // 1b. Playground slide
  const slX = -4.4,
    slZ = -35.2,
    slY = yardHeight(slX, slZ)
  for (const dx of [-0.58, 0.58]) {
    for (const dz of [-0.58, 0.58]) {
      yardMetalGeos.push(cylGeo(0.045, 0.045, 2.9, 6, slX + dx, slY + 1.4, slZ + dz, cRustRed))
    }
  }
  yardWoodGeos.push(boxGeo(1.22, 0.09, 1.22, slX, slY + 1.65, slZ))
  yardMetalGeos.push(boxGeo(1.2, 0.05, 0.05, slX, slY + 2.25, slZ - 0.58, cOchre))
  yardMetalGeos.push(boxGeo(0.05, 0.05, 1.2, slX - 0.58, slY + 2.25, slZ, cOchre))
  yardMetalGeos.push(boxGeo(0.05, 0.05, 1.2, slX + 0.58, slY + 2.25, slZ, cOchre))
  yardMetalGeos.push(boxGeo(1.48, 0.08, 0.85, slX, slY + 2.98, slZ - 0.34, cRustRed, 0, -0.35, 0))
  yardMetalGeos.push(boxGeo(1.48, 0.08, 0.85, slX, slY + 2.98, slZ + 0.34, cRustRed, 0, 0.35, 0))
  yardSnowGeos.push(boxGeo(1.44, 0.14, 0.82, slX, slY + 3.07, slZ - 0.34, null, 0, -0.35, 0))
  yardSnowGeos.push(boxGeo(1.44, 0.14, 0.82, slX, slY + 3.07, slZ + 0.34, null, 0, 0.35, 0))
  for (const dx of [-0.28, 0.28]) {
    const rail = new THREE.CylinderGeometry(0.028, 0.028, 1, 6)
    rail.applyMatrix4(
      strutMatrix(slX + dx, slY - 0.05, slZ - 1.32, slX + dx, slY + 1.65, slZ - 0.58, 1, 1),
    )
    tintGeo(rail, cOchre)
    yardMetalGeos.push(rail)
  }
  for (let st = 1; st <= 5; st++) {
    const f = st / 6
    yardMetalGeos.push(boxGeo(0.56, 0.04, 0.08, slX, slY + f * 1.62, slZ - 1.32 + f * 0.74, cOchre))
  }
  const chutePts = [
    [0, 1.62, 0.58],
    [0, 1.3, 1.15],
    [0, 0.82, 1.85],
    [0, 0.42, 2.55],
    [0, 0.3, 3.05],
  ]
  for (let i = 0; i < chutePts.length - 1; i++) {
    const a = chutePts[i],
      b = chutePts[i + 1]
    const len = Math.hypot(b[1] - a[1], b[2] - a[2])
    const pitch = Math.atan2(a[1] - b[1], b[2] - a[2])
    const my = slY + (a[1] + b[1]) * 0.5
    const mz = slZ + (a[2] + b[2]) * 0.5
    yardMetalGeos.push(boxGeo(0.56, 0.05, len + 0.06, slX, my, mz, 0xc8d0da, 0, pitch, 0))
    yardMetalGeos.push(
      boxGeo(0.05, 0.16, len + 0.06, slX - 0.29, my + 0.07, mz, cRustRed, 0, pitch, 0),
    )
    yardMetalGeos.push(
      boxGeo(0.05, 0.16, len + 0.06, slX + 0.29, my + 0.07, mz, cRustRed, 0, pitch, 0),
    )
  }
  yardMetalGeos.push(cylGeo(0.035, 0.035, 0.45, 6, slX, slY + 0.15, slZ + 2.85, cRustRed))

  // 1c. Pull-up bars
  const tuX = -8.8,
    tuZ = -38.8,
    tuY = yardHeight(tuX, tuZ)
  yardMetalGeos.push(cylGeo(0.045, 0.045, 2.45, 7, tuX - 1.3, tuY + 1.15, tuZ, cTeal))
  yardMetalGeos.push(cylGeo(0.045, 0.045, 2.45, 7, tuX, tuY + 1.15, tuZ, cTeal))
  yardMetalGeos.push(cylGeo(0.045, 0.045, 1.95, 7, tuX + 1.3, tuY + 0.9, tuZ, cTeal))
  const barHi = new THREE.CylinderGeometry(0.025, 0.025, 1.34, 7)
  barHi.rotateZ(Math.PI * 0.5)
  barHi.translate(tuX - 0.65, tuY + 2.3, tuZ)
  tintGeo(barHi, 0xbec6d0)
  yardMetalGeos.push(barHi)
  const barLo = new THREE.CylinderGeometry(0.025, 0.025, 1.34, 7)
  barLo.rotateZ(Math.PI * 0.5)
  barLo.translate(tuX + 0.65, tuY + 1.82, tuZ)
  tintGeo(barLo, 0xbec6d0)
  yardMetalGeos.push(barLo)

  // 1d. Half-buried sandbox rim
  const sbX = -3.8,
    sbZ = -31.2,
    sbY = yardHeight(sbX, sbZ)
  yardWoodGeos.push(boxGeo(2.4, 0.24, 0.14, sbX, sbY + 0.06, sbZ - 1.15))
  yardWoodGeos.push(boxGeo(2.4, 0.24, 0.14, sbX, sbY + 0.06, sbZ + 1.15))
  yardWoodGeos.push(boxGeo(0.14, 0.24, 2.4, sbX - 1.15, sbY + 0.06, sbZ))
  yardWoodGeos.push(boxGeo(0.14, 0.24, 2.4, sbX + 1.15, sbY + 0.06, sbZ))

  // 2. Benches & trash bins
  const BENCHES = [
    { x: -6.8, z: -14.8, yaw: 0.08 },
    { x: 6.4, z: -14.4, yaw: -0.06 },
    { x: 16.0, z: -15.0, yaw: -0.1 },
    { x: -13.2, z: -29.2, yaw: 1.25 },
    { x: -1.4, z: -33.2, yaw: -1.45 },
    { x: 7.4, z: -34.0, yaw: 0.35 },
  ]
  for (const bn of BENCHES) {
    const by = yardHeight(bn.x, bn.z)
    const bm = place(bn.x, by, bn.z, bn.yaw)
    const addM = (arr, g) => {
      g.applyMatrix4(bm)
      arr.push(g)
    }
    for (const lx of [-0.72, 0.72]) {
      addM(yardMetalGeos, boxGeo(0.07, 0.46, 0.48, lx, 0.23, 0, 0x2a2f35))
      addM(yardMetalGeos, boxGeo(0.06, 0.56, 0.06, lx, 0.68, -0.22, 0x2a2f35, 0, -0.18, 0))
      addM(yardMetalGeos, boxGeo(0.06, 0.05, 0.46, lx, 0.64, 0.02, 0x2a2f35))
    }
    for (const sz of [-0.14, 0.02, 0.18]) {
      addM(yardWoodGeos, boxGeo(1.76, 0.045, 0.12, 0, 0.46, sz))
    }
    for (const sy of [0.68, 0.86]) {
      addM(
        yardWoodGeos,
        boxGeo(1.76, 0.12, 0.04, 0, sy, -0.22 - (sy - 0.5) * 0.18, null, 0, -0.18, 0),
      )
    }
    addM(yardSnowGeos, boxGeo(1.68, 0.11, 0.38, 0, 0.54, 0.02))
    addM(yardSnowGeos, boxGeo(1.66, 0.09, 0.1, 0, 0.96, -0.3))

    addM(yardMetalGeos, cylGeo(0.18, 0.15, 0.54, 8, 1.18, 0.34, 0.06, 0x3b5848))
    addM(yardMetalGeos, cylGeo(0.03, 0.03, 0.62, 6, 1.18, 0.31, -0.14, 0x2b3036))
    addM(yardSnowGeos, cylGeo(0.17, 0.17, 0.08, 8, 1.18, 0.62, 0.06))
  }

  // 3. Brick transformer substation with clean world-scaled UVs & zero coplanar z-fighting!
  const trX = 21.5,
    trZ = -36.5,
    trY = yardHeight(trX, trZ) - 0.15
  const trM = place(trX, trY, trZ, -0.12)
  const addTr = (arr, g) => {
    g.applyMatrix4(trM)
    arr.push(g)
  }
  addTr(yardBrickGeos, worldUVBox(5.2, 3.85, 3.9, 0, 2.08, 0, 1.65))
  addTr(yardDarkGeos, boxGeo(5.46, 0.44, 4.16, 0, 0.22, 0, 0x525860)) // plinth clearly outside wall
  addTr(yardDarkGeos, boxGeo(5.68, 0.26, 4.38, 0, 4.14, 0, 0x868c96)) // overhanging concrete roof
  addTr(yardSnowGeos, boxGeo(5.54, 0.32, 4.24, 0, 4.4, 0))
  // Steel double doors clearly offset proud of the +Z wall (wall front is z = +1.95)
  addTr(yardMetalGeos, boxGeo(1.75, 2.35, 0.1, -1.0, 1.55, 2.01, 0x34463c))
  addTr(yardMetalGeos, boxGeo(0.95, 1.85, 0.1, 1.25, 1.35, 2.01, 0x34463c))
  addTr(yardMetalGeos, boxGeo(0.32, 0.28, 0.04, -1.0, 1.85, 2.075, 0xc99c2e))
  const insWorld = []
  for (const ix of [-1.2, 0, 1.2]) {
    addTr(yardMetalGeos, cylGeo(0.06, 0.09, 0.65, 6, ix, 4.55, -1.3, 0x6b483b))
    _v.set(ix, 4.86, -1.3).applyMatrix4(trM)
    insWorld.push(_v.clone())
  }

  // 4. Utility poles & sagging overhead wires
  const poleCoords = [
    [29.5, -27.5],
    [12.5, -45.5],
    [-19.5, -44.5],
  ]
  const poleTops = []
  for (const [px, pz] of poleCoords) {
    const py = yardHeight(px, pz) - 0.1
    yardDarkGeos.push(cylGeo(0.11, 0.16, 7.6, 8, px, py + 3.8, pz, 0x767c84))
    yardMetalGeos.push(boxGeo(1.4, 0.09, 0.09, px, py + 7.25, pz, 0x393f47))
    poleTops.push(new THREE.Vector3(px, py + 7.25, pz))
  }
  const addWire = (pA, pB, sag = 0.75) => {
    const segs = 10
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs,
        t1 = (i + 1) / segs
      const x0 = THREE.MathUtils.lerp(pA.x, pB.x, t0)
      const y0 = THREE.MathUtils.lerp(pA.y, pB.y, t0) - Math.sin(t0 * Math.PI) * sag
      const z0 = THREE.MathUtils.lerp(pA.z, pB.z, t0)
      const x1 = THREE.MathUtils.lerp(pA.x, pB.x, t1)
      const y1 = THREE.MathUtils.lerp(pA.y, pB.y, t1) - Math.sin(t1 * Math.PI) * sag
      const z1 = THREE.MathUtils.lerp(pA.z, pB.z, t1)
      const cyl = new THREE.CylinderGeometry(0.016, 0.016, 1, 4)
      cyl.applyMatrix4(strutMatrix(x0, y0, z0, x1, y1, z1, 1, 1))
      tintGeo(cyl, 0x1c2026)
      yardDarkGeos.push(cyl)
    }
  }
  addWire(insWorld[0], poleTops[1], 0.65)
  addWire(insWorld[2], poleTops[0], 0.55)
  addWire(poleTops[1], poleTops[2], 1.35)
  addWire(poleTops[1], new THREE.Vector3(16.0, BASE_Y + 8.5, -52.2), 0.45)
  addWire(poleTops[0], new THREE.Vector3(38.0, BASE_Y + 8.0, -34.0), 0.7)

  // 5. Yard street lamps (slim 6cm->4cm poles; two near poles shifted cleanly outside out & window frames!)
  const LAMP_SPOTS = [
    { x: -24.0, z: -17.4, yaw: Math.PI },
    { x: -12.6, z: -17.3, yaw: Math.PI, light: true },
    { x: 14.6, z: -17.3, yaw: Math.PI, light: true },
    { x: 26.5, z: -17.6, yaw: Math.PI },
    { x: -13.0, z: -27.5, yaw: 0, light: true },
    { x: 3.5, z: -27.5, yaw: 0, light: true },
    { x: 17.5, z: -27.2, yaw: 0 },
    { x: -6.5, z: -44.2, yaw: 0, light: true },
    { x: 11.5, z: -44.2, yaw: 0 },
  ]
  const lampHeadPositions = []
  const lampPointLights = []

  for (const lp of LAMP_SPOTS) {
    const ly = yardHeight(lp.x, lp.z) - 0.1
    const lm = place(lp.x, ly, lp.z, lp.yaw)
    const addL = (arr, g) => {
      g.applyMatrix4(lm)
      arr.push(g)
    }
    // Slender realistic pole: 6cm radius at ground tapering smoothly to 4cm at top
    addL(yardMetalGeos, cylGeo(0.04, 0.06, 6.9, 8, 0, 3.45, 0, cPole))
    const arm = new THREE.CylinderGeometry(0.024, 0.034, 1, 6)
    arm.applyMatrix4(strutMatrix(0, 6.76, 0, 0, 7.22, 1.16, 1, 1))
    tintGeo(arm, cPole)
    addL(yardMetalGeos, arm)
    addL(yardMetalGeos, boxGeo(0.26, 0.12, 0.52, 0, 7.24, 1.3, 0x5c6470))

    _v.set(0, 7.14, 1.32).applyMatrix4(lm)
    lampHeadPositions.push(_v.clone())

    if (lp.light) {
      // Warm amber pool with tight falloff; very gentle in golden, strong at night
      const pl = new THREE.PointLight(0xffa644, 5, 16, 1.9)
      pl.position.set(_v.x, _v.y - 0.25, _v.z)
      pl.castShadow = false
      scene.add(pl)
      lampPointLights.push(pl)
    }
  }

  const fgLampIdx = [1, 2, 5, 4]
  for (let i = 0; i < 4; i++) {
    U.uLampPos.value[i].copy(lampHeadPositions[fgLampIdx[i]])
  }

  // Build merged near-yard meshes (brick transformer castShadow = true, clean receiveShadow)
  const castNear = quality === 'high'
  addMerged(yardMetalGeos, mats.paintedMetal, castNear, true, 'yardPropsMetal')
  addMerged(yardWoodGeos, mats.wood, castNear, true, 'yardPropsWood')
  addMerged(yardSnowGeos, mats.snowCap, false, true, 'yardPropsSnow')
  addMerged(yardBrickGeos, mats.brick, castNear, true, 'transformerBrick')
  addMerged(yardDarkGeos, mats.darkConcrete, castNear, true, 'yardPropsConcrete')

  // Instanced emissive lamp diffusers
  const allBulbPos = [...lampHeadPositions, ...porchLampPos]
  const bulbGeo = tracker.geo(new THREE.SphereGeometry(0.14, 8, 6))
  const bulbMat = tracker.mat(
    new THREE.ShaderMaterial({
      fog: false,
      uniforms: { uLampGlow: U.uLampGlow },
      vertexShader: `
      void main() {
        vec4 wp = instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * wp;
      }`,
      fragmentShader: `
      uniform float uLampGlow;
      void main() {
        vec3 col = mix(vec3(0.45, 0.48, 0.52), vec3(3.0, 1.72, 0.62) * max(uLampGlow, 0.1), smoothstep(0.05, 0.35, uLampGlow));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
  const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, allBulbPos.length)
  for (let i = 0; i < allBulbPos.length; i++) {
    const p = allBulbPos[i]
    const isPorch = i >= lampHeadPositions.length
    bulbMesh.setMatrixAt(
      i,
      place(p.x, p.y, p.z, 0, isPorch ? 0.75 : 1.15, 0.65, isPorch ? 0.75 : 1.65),
    )
  }
  bulbMesh.instanceMatrix.needsUpdate = true
  bulbMesh.computeBoundingSphere()
  tracker.mesh(bulbMesh)
  group.add(bulbMesh)

  // Volumetric downward light cones under the 9 streetlamps
  const coneH = 7.4
  const coneGeo = tracker.geo(new THREE.ConeGeometry(3.5, coneH, 20, 1, true))
  coneGeo.translate(0, -coneH * 0.5, 0)
  const coneMat = tracker.mat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: { uLampGlow: U.uLampGlow, uNight: U.uNight, uH: { value: coneH } },
      vertexShader: `
      varying vec3 vN, vV;
      varying float vY;
      void main() {
        vY = -position.y / ${coneH.toFixed(1)};
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vV = -mv.xyz;
        vN = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * mv;
      }`,
      fragmentShader: `
      uniform float uLampGlow, uNight;
      varying vec3 vN, vV;
      varying float vY;
      void main() {
        float edge = pow(max(abs(dot(normalize(vN), normalize(vV))), 1e-4), 1.75);
        float falloff = pow(max(clamp(1.0 - vY, 0.0, 1.0), 1e-4), 2.15) * smoothstep(0.0, 0.12, vY);
        float str = uLampGlow * (0.028 + 0.052 * uNight);
        vec3 col = vec3(1.0, 0.64, 0.24) * falloff * edge * str;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
  const coneMesh = new THREE.InstancedMesh(coneGeo, coneMat, lampHeadPositions.length)
  for (let i = 0; i < lampHeadPositions.length; i++) {
    const p = lampHeadPositions[i]
    coneMesh.setMatrixAt(i, place(p.x, p.y - 0.05, p.z))
  }
  coneMesh.instanceMatrix.needsUpdate = true
  coneMesh.computeBoundingSphere()
  coneMesh.renderOrder = 6
  tracker.mesh(coneMesh)
  group.add(coneMesh)

  // Additive halos on streetlamps & porch lamps
  const haloGeo = tracker.geo(new THREE.PlaneGeometry(1, 1))
  const haloMat = tracker.mat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: { uMap: { value: mats.textures.haloTex }, uLampGlow: U.uLampGlow },
      vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 center = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float sc = length(instanceMatrix[0].xyz);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        gl_Position = projectionMatrix * viewMatrix * vec4(center + (right * position.x + up * position.y) * sc, 1.0);
      }`,
      fragmentShader: `
      uniform sampler2D uMap;
      uniform float uLampGlow;
      varying vec2 vUv;
      void main() {
        float a = texture2D(uMap, vUv).a * uLampGlow * 0.45;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vec3(1.0, 0.66, 0.26) * a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
  const haloMesh = new THREE.InstancedMesh(haloGeo, haloMat, allBulbPos.length)
  for (let i = 0; i < allBulbPos.length; i++) {
    const p = allBulbPos[i]
    const sz = i >= lampHeadPositions.length ? 1.55 : 2.9
    haloMesh.setMatrixAt(i, place(p.x, p.y, p.z, 0, sz, sz, sz))
  }
  haloMesh.instanceMatrix.needsUpdate = true
  haloMesh.computeBoundingSphere()
  haloMesh.renderOrder = 7
  tracker.mesh(haloMesh)
  group.add(haloMesh)

  // 6. Low courtyard metal fence (~170 instanced sections)
  const fenceKit = new Kit(tracker)
  const fSecParts = [
    cylGeo(0.028, 0.028, 0.62, 5, -0.6, 0.31, 0, 0x384d46),
    boxGeo(1.22, 0.035, 0.035, 0, 0.5, 0, 0x384d46),
    boxGeo(1.22, 0.035, 0.035, 0, 0.16, 0, 0x384d46),
    boxGeo(1.18, 0.06, 0.07, 0, 0.55, 0, 0xe8eff8),
  ]
  const fencePickets = quality === 'high' ? [-0.36, -0.12, 0.12, 0.36] : [-0.26, 0.26]
  for (const fx of fencePickets) {
    fSecParts.push(boxGeo(0.024, 0.42, 0.024, fx, 0.33, 0, 0x425951))
  }
  const fSecGeo = safeMerge(fSecParts)
  fenceKit.def('lowFence', fSecGeo, mats.paintedMetal, { cast: castNear, receive: true })

  const addFenceRun = (ax, az, bx, bz, gapStart = -1, gapEnd = -1) => {
    const len = Math.hypot(bx - ax, bz - az)
    const n = Math.max(1, Math.round(len / 1.22))
    const yaw = -Math.atan2(bz - az, bx - ax)
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n
      if (f > gapStart && f < gapEnd) continue
      const fx = THREE.MathUtils.lerp(ax, bx, f)
      const fz = THREE.MathUtils.lerp(az, bz, f)
      const fy = yardHeight(fx, fz) - 0.04
      fenceKit.add('lowFence', placeEuler(fx, fy, fz, (r() - 0.5) * 0.04, yaw, (r() - 0.5) * 0.03))
    }
  }
  addFenceRun(-15.2, -28.0, -1.2, -28.0, 0.65, 0.85)
  addFenceRun(-15.2, -28.0, -15.2, -41.5)
  addFenceRun(-15.2, -41.5, 0.8, -41.5, 0.72, 0.9)
  addFenceRun(0.8, -29.0, 0.8, -41.5, 0.32, 0.54)
  addFenceRun(-32.0, -13.1, -5.2, -13.1)
  addFenceRun(1.0, -13.1, 32.0, -13.1)
  addFenceRun(5.0, -27.6, 26.0, -27.6)
  addFenceRun(-32.0, -27.8, -16.5, -27.8)
  fenceKit.build(group)

  // 7. Parked snow-covered cars using the simplified sculpted sedan loft (NO boxes!)
  const parkedKit = new Kit(tracker)
  const { bodyGeo: pBodyGeo, cabinGeo: pCabinGeo, snowGeo: pSnowGeo } = buildParkedCarGeometries()
  const pWheelGeo = new THREE.CylinderGeometry(0.325, 0.325, 0.22, quality === 'high' ? 12 : 8)
  pWheelGeo.rotateZ(Math.PI * 0.5)

  parkedKit.def('parkedBody', pBodyGeo, mats.parkedCarPaint, { cast: castNear, receive: true })
  parkedKit.def('parkedCabin', pCabinGeo, mats.carGlass, { cast: false, receive: true })
  parkedKit.def('parkedSnow', pSnowGeo, mats.snowCap, { cast: false, receive: true })
  parkedKit.def('parkedWheel', pWheelGeo, mats.rubber, { cast: false, receive: true })

  const parkedCarBoxes = []
  const _pcCol = new THREE.Color()
  for (const pc of PARKED_CARS) {
    const py = yardHeight(pc.x, pc.z) - 0.04
    const cm = place(pc.x, py, pc.z, pc.yaw)
    _pcCol.setHex(pc.color)
    parkedKit.add('parkedBody', cm, _pcCol.clone())
    parkedKit.add('parkedCabin', cm)
    parkedKit.add('parkedSnow', cm)
    for (const wx of [-0.81, 0.81]) {
      for (const wz of [-1.34, 1.36]) {
        _lm.copy(place(wx, 0.33, wz))
        _bm.multiplyMatrices(cm, _lm)
        parkedKit.add('parkedWheel', _bm.clone())
      }
    }
    parkedCarBoxes.push({
      cx: pc.x,
      cy: py + 0.78,
      cz: pc.z,
      cosY: Math.cos(pc.yaw),
      sinY: Math.sin(pc.yaw),
      hx: 0.96,
      hy: 0.78,
      hz: 2.25,
    })
  }
  parkedKit.build(group)

  // ---- Per-frame update (zero allocations!) ----
  const _smokeLitDay = new THREE.Color('#eef4fc')
  const _smokeShadeDay = new THREE.Color('#7f90a8')
  const _smokeLitGold = new THREE.Color('#ffb258')
  const _smokeShadeGold = new THREE.Color('#191c28')
  const _smokeLitNight = new THREE.Color('#2d334a')
  const _smokeShadeNight = new THREE.Color('#060914')
  const _tmpLit = new THREE.Color()
  const _tmpShade = new THREE.Color()
  const _tmpC = new THREE.Color()
  const _uM = new THREE.Matrix4()
  const _uP = new THREE.Vector3()
  const _uQ = new THREE.Quaternion()
  const _uS = new THREE.Vector3(1, 1, 1)

  function update(t, animT) {
    const wD = U.uDay.value,
      wG = U.uGolden.value,
      wN = U.uNight.value

    _tmpLit.setRGB(0, 0, 0)
    _tmpC.copy(_smokeLitDay).multiplyScalar(wD)
    _tmpLit.add(_tmpC)
    _tmpC.copy(_smokeLitGold).multiplyScalar(wG)
    _tmpLit.add(_tmpC)
    _tmpC.copy(_smokeLitNight).multiplyScalar(wN)
    _tmpLit.add(_tmpC)

    _tmpShade.setRGB(0, 0, 0)
    _tmpC.copy(_smokeShadeDay).multiplyScalar(wD)
    _tmpShade.add(_tmpC)
    _tmpC.copy(_smokeShadeGold).multiplyScalar(wG)
    _tmpShade.add(_tmpC)
    _tmpC.copy(_smokeShadeNight).multiplyScalar(wN)
    _tmpShade.add(_tmpC)

    winMat.uniforms.uFogDensity.value = scene.fog.density

    for (let i = 0; i < smokePlumes.length; i++) {
      const u = smokePlumes[i].mat.uniforms
      u.uLit.value.copy(_tmpLit)
      u.uShade.value.copy(_tmpShade)
      u.uFogDens.value = scene.fog.density
    }

    if (lowSmokeMesh && lowSmokeSeeds) {
      const spArr = lowSmokeMesh.geometry.attributes.aSp.array
      lowSmokeMesh.material.uniforms.uLit.value.copy(_tmpLit)
      lowSmokeMesh.material.uniforms.uShade.value.copy(_tmpShade)
      for (let i = 0; i < lowSmokeSeeds.length; i++) {
        const sd = lowSmokeSeeds[i]
        const age = (sd.phase + animT * 0.038) % 1
        const a = Math.max(age, 1e-4)
        const h = sd.st.hPlume * Math.pow(a, 0.62)
        const dx = sd.st.drift[0] * Math.pow(a, 1.38)
        const dz = sd.st.drift[1] * Math.pow(a, 1.35)
        const turb = 0.6 + age * 4.5
        _uP.set(
          sd.st.x + dx + Math.sin(animT * 0.8 + sd.wob) * turb,
          sd.st.topY + h + Math.cos(animT * 0.65 + sd.wob) * turb * 0.6 + sd.wob2 * age * 4.2,
          sd.st.z + dz + Math.cos(animT * 0.6 + sd.wob) * turb * 0.7,
        )
        _uM.compose(_uP, _uQ, _uS)
        lowSmokeMesh.setMatrixAt(i, _uM)
        spArr[i * 3] = age
        // Width matches stack diameter at mouth (~3.2m), 3x wider at ~40m (~10m), merging downwind
        spArr[i * 3 + 1] = (sd.st.rTop * 2.5 + sd.st.spread * 2.15 * Math.pow(a, 1.42)) * sd.sz
        spArr[i * 3 + 2] = sd.wob + age * 1.4
      }
      lowSmokeMesh.instanceMatrix.needsUpdate = true
      lowSmokeMesh.geometry.attributes.aSp.needsUpdate = true
    }

    // Roof vent steam & basement entrance steam plumes
    const vpArr = ventMesh.geometry.attributes.aVp.array
    ventMat.uniforms.uTint.value.copy(_tmpLit).lerp(_smokeLitDay, 0.25)
    let vi = 0
    for (let o = 0; o < steamOrigins.length; o++) {
      const so = steamOrigins[o]
      const org = so.pos
      const isBase = so.isBasement
      for (let k = 0; k < puffsPerSteam; k++, vi++) {
        const rate = isBase ? 0.26 : 0.16
        const age = (k / puffsPerSteam + animT * rate + o * 0.19) % 1
        const driftX = isBase ? age * 2.8 : age * 6.2
        const riseY = isBase ? age * 2.5 : age * 4.6
        const driftZ = isBase ? age * 1.35 : age * 0.9
        _uP.set(
          org.x + driftX + Math.sin(animT * 1.2 + vi) * (isBase ? 0.22 : 0.45),
          org.y + riseY,
          org.z + driftZ,
        )
        _uM.compose(_uP, _uQ, _uS)
        ventMesh.setMatrixAt(vi, _uM)
        const fade = Math.sin(age * Math.PI) * (1 - age * 0.25)
        vpArr[vi * 3] = fade * (isBase ? 0.44 : 0.38)
        vpArr[vi * 3 + 1] = isBase ? 0.55 + age * 2.2 : 1.3 + age * 4.2
        vpArr[vi * 3 + 2] = vi * 1.3 + animT * 0.3
      }
    }
    ventMesh.instanceMatrix.needsUpdate = true
    ventMesh.geometry.attributes.aVp.needsUpdate = true

    const windAmt = U.uWind.value
    for (let i = 0; i < swingPivots.length; i++) {
      const sp = swingPivots[i]
      sp.piv.rotation.x = Math.sin(animT * 1.55 + sp.phase) * 0.055 * windAmt
    }

    // Warm streetlamp pools: weak & subtle in golden (lampGlow ~0.3 -> ~4.2), rich at night (~40.6)
    const plInt = U.uLampGlow.value * (14.0 + 14.0 * U.uNight.value)
    for (let i = 0; i < lampPointLights.length; i++) {
      lampPointLights[i].intensity = plInt
    }
  }

  const instanceCount =
    winMatrices.length +
    balcOpenMats.length +
    balcGlazedMats.length * 2 +
    laundryMats.length +
    fenceKit.totalCount() +
    parkedKit.totalCount() +
    allBulbPos.length * 2 +
    lampHeadPositions.length +
    ventTotal

  return { group, parkedCarBoxes, lampHeadPositions, update, instanceCount }
}
