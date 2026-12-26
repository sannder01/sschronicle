import { AdditiveBlending, BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, Vector2, Vector4 } from 'three'
import { NOISE, PLACE } from './glsl'
import { perspective, plane, random, through } from './math'

const pic = (view) => ({ value: new Vector4(view.plate.w, view.plate.h, view.plate.wide, view.plate.tan) })

function attach(view, mesh, order, step) {
  mesh.frustumCulled = false
  mesh.renderOrder = order
  view.scene.add(mesh)
  const one = {
    mesh,
    step,
    dispose() {
      view.scene.remove(mesh)
      view.fx.delete(one)
      mesh.geometry.dispose()
      mesh.material.dispose()
    },
  }
  view.fx.add(one)
  return one
}

const flicker = {
  /** A log fire: slow breathing and quick tongues. */
  fire: (t, s) => 0.78 + 0.13 * Math.sin(t * 2.3 + s) + 0.1 * Math.sin(t * 7.9 + s * 3) + 0.08 * Math.sin(t * 17.3 + s * 5),
  candle: (t, s) => 0.9 + 0.06 * Math.sin(t * 3.1 + s) + 0.05 * Math.sin(t * 11.7 + s * 2),
  magic: (t, s) => 0.86 + 0.14 * Math.sin(t * 1.4 + s),
  steady: () => 1,
}

/** A light that moves over the painted relief. at: picture pixels, reach: picture pixels, color: [r, g, b]. */
export function light(view, { at, near, reach = 500, color = [1, 0.62, 0.28], power = 1, kind = 'steady', seed = 1 }) {
  const one = { at, near, reach, color, power, flicker: (t) => flicker[kind](t, seed) }
  view.lights.add(one)
  return Object.assign(one, { dispose: () => view.lights.delete(one) })
}

const flameVertex = /* glsl */ `
precision highp float;
${PLACE}
in vec2 aAt;
in vec4 aShape; // width, height, nearness, seed
in float aHeat;
out vec2 vQ;
out vec2 vSize;
out float vSeed;
out float vHeat;
uniform float uHalo;
void main() {
  vec2 size = aShape.xy;
  float big = max(size.x, size.y) * uHalo;
  vec2 q = position.xy * (size + 2. * big);
  vQ = vec2(q.x / (size.x * .5), .5 + q.y / size.y);
  vSize = size;
  vSeed = aShape.w;
  vHeat = aHeat;
  gl_Position = place(aAt + vec2(q.x, -q.y - size.y * .5), aShape.z);
}
`
const flameFragment = /* glsl */ `
precision highp float;
uniform float uTime, uWide, uBright, uHalo;
uniform vec3 uEdge, uBody, uCore, uGlow;
in vec2 vQ;
in vec2 vSize;
in float vSeed;
in float vHeat;
out vec4 color;
${NOISE}
void main() {
  float t = uTime + vSeed * 19.;
  float y = vQ.y, x = vQ.x;
  vec3 c = vec3(0);
  float a = 0.;
  if (vHeat > .01) {
    float up = clamp(y, 0., 1.4);
    float n = fbm(vec2(x * 1.3 * uWide, y * 1.5 - t * 1.5) + vSeed * 7.);
    float m = noise(vec2(x * 3.1 * uWide, y * 3.2 - t * 3.1) + vSeed * 3.);
    float bend = (noise(vec2(t * .9, vSeed * 5.)) - .5) * .7 * up * up + (n - .5) * .5 * up;
    float width = uWide > 1.5
      ? (.95 - .55 * up) * smoothstep(-.02, .1, y)
      : .62 * sqrt(clamp(y * 3.4, 0., 1.)) * (1. - pow(clamp(up, 0., 1.), 1.7));
    float f = (width - abs(x - bend)) * 1.6;
    f = min(f, (uWide > 1.5 ? .35 + .75 * n + .25 * m : 1.02) * vHeat - up * (uWide > 1.5 ? 1. : .92));
    f += uWide > 1.5 ? (m - .5) * .22 : 0.;
    f *= smoothstep(-.03, .05, y);
    float edge = smoothstep(.0, .07, f), body = smoothstep(.13, .21, f), core = smoothstep(.29, .4, f);
    c = mix(uEdge, uBody, body);
    c = mix(c, uCore, core);
    a = edge * mix(.82, 1., body);
    c *= a * uBright;
  }
  vec2 g = vec2(x * vSize.x * .5, (y - .42) * vSize.y) / max(vSize.x, vSize.y);
  float breath = .86 + .14 * noise(vec2(t * 2.4, vSeed));
  float glow = exp(-dot(g, g) * 2.6) * .34 + exp(-dot(g, g) * .75) * .15;
  glow *= smoothstep(.5 + uHalo, .2 + uHalo * .5, length(g));
  vec3 light = uGlow * glow * breath * vHeat;
  color = vec4(c + light * (1. - a * .5), a);
}
`

const HEAT = {
  fire: [[0.86, 0.24, 0.07], [1, 0.58, 0.14], [1, 0.93, 0.62], [1, 0.45, 0.12]],
  candle: [[0.95, 0.42, 0.1], [1, 0.72, 0.28], [1, 0.97, 0.8], [1, 0.6, 0.22]],
  magic: [[0.1, 0.42, 0.9], [0.32, 0.78, 1], [0.9, 1, 1], [0.24, 0.62, 1]],
  green: [[0.1, 0.5, 0.35], [0.3, 0.9, 0.6], [0.9, 1, 0.9], [0.2, 0.8, 0.5]],
}

/**
 * Painted fire that moves. list: [{ at: [x, y] foot of the flame, size: [w, h], heat: 0..1, near? }].
 * wide: 1 for a candle, 2-4 for a hearth or a torch.
 */
export function flames(view, { list, tint = 'candle', wide = 1, halo = 1.6, lift = 0.05, bright = 1 }) {
  const base = new BufferGeometry()
  base.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3))
  base.setIndex([0, 1, 2, 0, 2, 3])
  const geometry = new InstancedBufferGeometry()
  geometry.index = base.index
  geometry.setAttribute('position', base.getAttribute('position'))
  const n = list.length
  const at = new InstancedBufferAttribute(new Float32Array(n * 2), 2)
  const shape = new InstancedBufferAttribute(new Float32Array(n * 4), 4)
  const heat = new InstancedBufferAttribute(new Float32Array(n), 1)
  const rnd = random(n * 97 + 5)
  const goal = []
  list.forEach((one, i) => {
    at.setXY(i, ...one.at)
    shape.setXYZW(i, one.size[0], one.size[1], 1, rnd() * 10)
    goal[i] = one.heat ?? 1
    heat.setX(i, goal[i])
  })
  geometry.setAttribute('aAt', at)
  geometry.setAttribute('aShape', shape)
  geometry.setAttribute('aHeat', heat)
  geometry.instanceCount = n
  const [edge, body, core, glow] = HEAT[tint]
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: flameVertex,
    fragmentShader: flameFragment,
    uniforms: {
      uPic: pic(view),
      uTime: { value: 0 },
      uWide: { value: wide },
      uHalo: { value: halo },
      uBright: { value: bright },
      uEdge: { value: edge },
      uBody: { value: body },
      uCore: { value: core },
      uGlow: { value: glow },
    },
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  })
  let placed = false
  const one = attach(view, new Mesh(geometry, material), 6, (dt, time) => {
    material.uniforms.uTime.value = time
    if (!placed && view.plate.grid) {
      placed = true
      list.forEach((flame, i) => shape.setZ(i, flame.near ?? view.plate.depth(...flame.at) + lift))
      shape.needsUpdate = true
    }
    let moved = false
    for (let i = 0; i < n; i++) {
      const h = heat.getX(i)
      if (Math.abs(h - goal[i]) > 0.002) {
        heat.setX(i, h + (goal[i] - h) * (1 - Math.exp(-dt * 5)))
        moved = true
      }
    }
    if (moved) heat.needsUpdate = true
  })
  /** Lights or puts out one flame, softly. */
  one.heat = (i, value) => (goal[i] = value)
  return one
}

const moteVertex = /* glsl */ `
precision highp float;
${PLACE}
in vec4 aSeed;
uniform float uTime, uScale, uTwinkle, uRise;
uniform vec4 uBox;   // x0, y0, x1, y1 in picture pixels
uniform vec2 uNear;  // nearness of the farthest and the nearest
uniform vec2 uGo;    // picture pixels a second
uniform vec2 uSwing; // picture pixels, turns a second
uniform vec2 uSize;  // picture pixels
out float vA;
out float vTurn;
out float vPick;
void main() {
  vec2 size = uBox.zw - uBox.xy;
  float pace = .55 + .9 * aSeed.z;
  vec2 p = fract(aSeed.xy + uGo * uTime * pace / size);
  float life = uRise > .5 ? 1. - p.y : .5;
  vec2 px = uBox.xy + p * size;
  float s = uTime * uSwing.y * (.6 + aSeed.w) * 6.283 + aSeed.x * 40.;
  px += vec2(sin(s) + .4 * sin(s * 2.7), .35 * cos(s * .8)) * uSwing.x;
  if (uRise > .5) px.x = mix(uBox.x + size.x * .5, px.x, .35 + life);
  float d = mix(uNear.x, uNear.y, aSeed.w);
  gl_Position = place(px, d);
  float grow = .55 + .9 * aSeed.w;
  gl_PointSize = max(1.5, mix(uSize.x, uSize.y, aSeed.z * aSeed.z) * uScale * grow);
  vec2 e = smoothstep(vec2(0), vec2(.09), p) * smoothstep(vec2(0), vec2(.09), 1. - p);
  vA = (uRise > .5 ? smoothstep(0., .06, life) * pow(1. - life, .8) : e.x * e.y);
  vA *= mix(1., .35 + .65 * sin(uTime * (1. + aSeed.x * 2.5) + aSeed.y * 40.), uTwinkle);
  vTurn = uTime * (aSeed.x - .5) * 3. + aSeed.y * 6.28;
  vPick = aSeed.z;
}
`
const moteFragment = /* glsl */ `
precision highp float;
uniform vec3 uColor, uColor2;
uniform float uPower;
uniform int uKind;
in float vA;
in float vTurn;
in float vPick;
out vec4 color;
void main() {
  vec2 q = gl_PointCoord * 2. - 1.;
  float a;
  if (uKind == 1) { // petal or leaf, tumbling
    float c = cos(vTurn), s = sin(vTurn);
    q = mat2(c, -s, s, c) * q;
    q.y *= 1.5 + .9 * sin(vTurn * 1.7);
    float w = .82 - q.x * q.x;
    a = smoothstep(.0, .16, w * .62 - abs(q.y));
  } else if (uKind == 2) { // spark with a cross of light
    float r = length(q);
    a = exp(-r * r * 9.) + .5 * exp(-abs(q.x) * 14. - abs(q.y) * 3.) + .5 * exp(-abs(q.y) * 14. - abs(q.x) * 3.);
    a *= smoothstep(1., .6, r);
  } else {
    float r = length(q);
    a = smoothstep(1., .15, r);
  }
  a *= max(vA, 0.) * uPower;
  if (a < .004) discard;
  color = vec4(mix(uColor, uColor2, vPick), a);
}
`

const MOTES = {
  dust: { count: 90, go: [5, -3], swing: [26, 0.03], size: [2, 6], color: [1, 0.9, 0.7], color2: [1, 0.82, 0.55], power: 0.5, twinkle: 0.8, add: true },
  snow: { count: 260, go: [-26, 118], swing: [22, 0.11], size: [4, 13], color: [0.93, 0.96, 1], color2: [1, 1, 1], power: 0.9 },
  rain: { count: 300, go: [-30, 900], swing: [0, 0], size: [2, 5], color: [0.7, 0.8, 0.95], power: 0.4 },
  embers: { count: 46, go: [6, -120], swing: [18, 0.35], size: [3, 8], color: [1, 0.5, 0.14], color2: [1, 0.78, 0.35], power: 1, rise: true, add: true, twinkle: 0.4 },
  petals: { count: 40, go: [34, 44], swing: [40, 0.09], size: [12, 26], color: [1, 0.76, 0.82], color2: [1, 0.9, 0.93], power: 0.95, kind: 1 },
  leaves: { count: 34, go: [40, 56], swing: [46, 0.08], size: [14, 30], color: [0.86, 0.42, 0.12], color2: [0.93, 0.68, 0.2], power: 0.95, kind: 1 },
  fireflies: { count: 34, go: [4, -4], swing: [70, 0.035], size: [9, 20], color: [0.95, 1, 0.5], color2: [0.7, 1, 0.45], power: 0.9, twinkle: 1, add: true },
  magic: { count: 60, go: [0, -26], swing: [24, 0.07], size: [5, 15], color: [0.45, 0.85, 1], color2: [0.85, 0.97, 1], power: 0.85, twinkle: 0.9, kind: 2, add: true },
  gold: { count: 60, go: [0, -18], swing: [20, 0.06], size: [5, 14], color: [1, 0.8, 0.4], color2: [1, 0.95, 0.75], power: 0.85, twinkle: 0.9, kind: 2, add: true },
  mist: { count: 16, go: [14, 0], swing: [40, 0.02], size: [260, 520], color: [0.85, 0.9, 0.95], power: 0.07 },
}

/**
 * Small things in the air. kind: one of MOTES, box: [x0, y0, x1, y1] in picture pixels,
 * near: [far, close] nearness; behind a window frame it is the nearness of the landscape.
 * Any setting of the kind can be given anew.
 */
export function motes(view, { kind = 'dust', box, near, ...own }) {
  const set = { swing: [10, 0.05], twinkle: 0, color2: null, kindOf: 0, ...MOTES[kind], ...own }
  const n = Math.max(1, Math.round(set.count * (view.stage.level.motes || 0.02)))
  const rnd = random((box[0] * 7 + box[1] * 13 + n) | 0 || 9)
  const seeds = new Float32Array(n * 4).map(() => rnd())
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3))
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 4))
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: moteVertex,
    fragmentShader: moteFragment,
    uniforms: {
      uPic: pic(view),
      uTime: { value: 0 },
      uScale: { value: 1 },
      uBox: { value: new Vector4(...box) },
      uNear: { value: new Vector2(...(near ?? view.plate.near)) },
      uGo: { value: new Vector2(...set.go) },
      uSwing: { value: new Vector2(...set.swing) },
      uSize: { value: new Vector2(...set.size) },
      uColor: { value: set.color },
      uColor2: { value: set.color2 ?? set.color },
      uPower: { value: set.power },
      uTwinkle: { value: set.twinkle },
      uRise: { value: set.rise ? 1 : 0 },
      uKind: { value: set.kind ?? 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: set.add ? AdditiveBlending : NormalBlending,
  })
  const one = attach(view, new Points(geometry, material), 8, (dt, time) => {
    material.uniforms.uTime.value = time
    material.uniforms.uScale.value = view.scale * view.stage.renderer.getPixelRatio()
  })
  one.power = (value) => (material.uniforms.uPower.value = set.power * value)
  return one
}

const quadVertex = /* glsl */ `
precision highp float;
${PLACE}
in vec3 aCorner; // picture pixels and nearness
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = place(aCorner.xy, aCorner.z);
}
`

/**
 * A piece of light or matter with its own shader, on a quad of the painting.
 * quad: four corners or rect: [x0, y0, x1, y1]; frag: body of `vec4 fx(vec2 uv)`, uv 0..1 from the top left,
 * uTime, noise(), fbm(), hash() and the given uniforms are at hand; the result has premultiplied alpha
 * (alpha 0 with a colour is pure light).
 */
export function quad(view, { rect, quad: corners, near, lift = 0.03, frag, uniforms = {}, order = 5, depthTest = true }) {
  const c = corners ?? [
    [rect[0], rect[1]],
    [rect[2], rect[1]],
    [rect[2], rect[3]],
    [rect[0], rect[3]],
  ]
  // split into a grid, otherwise the texture breaks along the diagonal in perspective
  const N = corners ? 14 : 1
  const count = (N + 1) * (N + 1)
  const corner = new BufferAttribute(new Float32Array(count * 3), 3)
  const uv = new Float32Array(count * 2)
  const index = []
  const solve = () => {
    const m = perspective(1, 1, c)
    const flat = plane(
      c.map(([x, y], i) => [x, y, (Array.isArray(near) ? near[i] : (near ?? view.plate.depth(x, y))) + lift]),
    )
    for (let j = 0; j <= N; j++)
      for (let i = 0; i <= N; i++) {
        const [x, y] = through(m, i / N, j / N)
        const n = j * (N + 1) + i
        corner.setXYZ(n, x, y, flat(x, y))
        uv.set([i / N, j / N], n * 2)
      }
    corner.needsUpdate = true
    geometry.getAttribute('uv').needsUpdate = true
  }
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i
      index.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2)
    }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('uv', new BufferAttribute(uv, 2))
  geometry.setAttribute('aCorner', corner)
  geometry.setIndex(index)
  const own = Object.fromEntries(Object.entries(uniforms).map(([key, value]) => [key, { value }]))
  const type = (v) =>
    typeof v === 'number' ? 'float' : Array.isArray(v) ? `vec${v.length}` : v?.isTexture ? 'sampler2D' : v?.isVector2 ? 'vec2' : v?.isVector3 ? 'vec3' : 'vec4'
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: quadVertex,
    fragmentShader: `precision highp float;
uniform float uTime;
${Object.entries(uniforms).map(([key, value]) => `uniform ${type(value)} ${key};`).join('\n')}
in vec2 vUv;
out vec4 color;
${NOISE}
${frag.includes('vec4 fx(') ? frag : `vec4 fx(vec2 uv) {\n${frag}\n}`}
void main() { color = fx(vUv); }`,
    uniforms: { uPic: pic(view), uTime: { value: 0 }, ...own },
    transparent: true,
    depthWrite: false,
    depthTest,
    side: DoubleSide,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  })
  let placed = false
  const one = attach(view, new Mesh(geometry, material), order, (dt, time) => {
    material.uniforms.uTime.value = time
    if (!placed && view.plate.grid) {
      placed = true
      solve()
    }
    one.live?.(material.uniforms, dt, time)
  })
  one.uniforms = material.uniforms
  return one
}

const burstVertex = /* glsl */ `
precision highp float;
${PLACE}
in vec4 aSeed;
uniform vec2 uAt;
uniform vec4 uForce; // speed, spread up, gravity, drag
uniform float uT, uNear, uScale, uSize;
out float vA;
out float vTurn;
out float vPick;
void main() {
  float turn = aSeed.x * 6.283;
  float speed = uForce.x * (.35 + .9 * aSeed.y);
  vec2 v = vec2(cos(turn), sin(turn)) * speed + vec2(0., -uForce.y);
  float k = (1. - exp(-uForce.w * uT)) / uForce.w;
  vec2 px = uAt + v * k + vec2(0., .5 * uForce.z * uT * uT);
  gl_Position = place(px, uNear);
  float life = clamp(uT / (.5 + .7 * aSeed.z), 0., 1.);
  gl_PointSize = max(1.5, uSize * (.5 + aSeed.w) * (1. - .5 * life) * uScale);
  vA = 1. - life * life;
  vTurn = uT * (aSeed.x - .5) * 14. + aSeed.y * 6.28;
  vPick = aSeed.w;
}
`

const BURSTS = {
  sparks: { count: 46, force: [340, 120, 520, 1.6], size: 13, kind: 2, color: [1, 0.72, 0.32], color2: [1, 0.96, 0.8], add: true },
  magic: { count: 60, force: [300, 60, -60, 2], size: 15, kind: 2, color: [0.4, 0.8, 1], color2: [0.9, 1, 1], add: true },
  petals: { count: 34, force: [260, 160, 260, 1.4], size: 24, kind: 1, color: [1, 0.75, 0.82], color2: [1, 0.93, 0.95] },
  leaves: { count: 26, force: [240, 160, 300, 1.4], size: 26, kind: 1, color: [0.45, 0.7, 0.3], color2: [0.7, 0.86, 0.45] },
  water: { count: 40, force: [220, 120, 900, 1], size: 11, kind: 0, color: [0.6, 0.86, 1], color2: [0.95, 1, 1] },
  dust: { count: 26, force: [130, 30, 60, 2.4], size: 34, kind: 0, color: [0.8, 0.72, 0.6], power: 0.35 },
  smoke: { count: 22, force: [70, 130, -80, 1.8], size: 60, kind: 0, color: [0.45, 0.42, 0.42], power: 0.3 },
}

/** Something flies apart once at a point of the painting. */
export function burst(view, { at, kind = 'sparks', near, ...own }) {
  const set = { power: 1, ...BURSTS[kind], ...own }
  const n = Math.max(4, Math.round(set.count * Math.max(0.4, view.stage.level.motes)))
  const seeds = new Float32Array(n * 4).map(() => Math.random())
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3))
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 4))
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: burstVertex,
    fragmentShader: moteFragment,
    uniforms: {
      uPic: pic(view),
      uAt: { value: new Vector2(...at) },
      uForce: { value: new Vector4(...set.force) },
      uT: { value: 0 },
      uNear: { value: near ?? view.plate.near[1] },
      uScale: { value: 1 },
      uSize: { value: set.size },
      uColor: { value: set.color },
      uColor2: { value: set.color2 ?? set.color },
      uPower: { value: set.power },
      uKind: { value: set.kind },
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: set.add ? AdditiveBlending : NormalBlending,
  })
  const u = material.uniforms
  const one = attach(view, new Points(geometry, material), 12, (dt) => {
    u.uT.value += dt
    u.uScale.value = view.scale * view.stage.renderer.getPixelRatio()
    if (u.uT.value > 1.3) one.dispose()
  })
  return one
}
