import { BufferAttribute, BufferGeometry, GLSL3, Group, Mesh, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three'
import PLATES from '../data/plates.json'
import { ART, dot, loadGrid } from './assets'
import { FlowMap } from './flow'
import { NOISE } from './glsl'

export const LIGHTS = 6
const COLS = 337
const ROWS = 190

let sheet
/** One bendable sheet for every painting: the shader moves its points to where the picture is. */
function geometry() {
  if (sheet) return sheet
  const index = new Uint16Array((COLS - 1) * (ROWS - 1) * 6)
  let n = 0
  for (let y = 0; y < ROWS - 1; y++)
    for (let x = 0; x < COLS - 1; x++) {
      const a = y * COLS + x
      index.set([a, a + COLS, a + 1, a + 1, a + COLS, a + COLS + 1], n)
      n += 6
    }
  sheet = new BufferGeometry()
  sheet.setIndex(new BufferAttribute(index, 1))
  sheet.setAttribute('position', new BufferAttribute(new Float32Array(COLS * ROWS * 3), 3))
  return sheet
}

const vertexShader = /* glsl */ `
precision highp float;
precision highp int;
uniform sampler2D uGrid;
uniform vec2 uRange;
uniform vec4 uPic;
uniform int uLayer;
out vec2 vUv;
out float vD;
void main() {
  ivec2 size = textureSize(uGrid, 0);
  ivec2 c = ivec2(gl_VertexID % size.x, gl_VertexID / size.x);
  vec4 g = texelFetch(uGrid, c, 0);
  float d = mix(uRange.x, uRange.y, uLayer == 0 ? g.r : g.g);
  vec2 uv = vec2(c) / vec2(size - 1);
  // the outer row is pulled away, so a leaning camera never sees past the canvas
  vec2 p = uv + vec2(c.x == 0 ? -.1 : c.x == size.x - 1 ? .1 : 0., c.y == 0 ? -.1 : c.y == size.y - 1 ? .1 : 0.);
  vUv = uv;
  vD = d;
  gl_Position = projectionMatrix * viewMatrix * vec4(vec2(p.x * 2. - 1., 1. - p.y * 2.) * uPic.zw, -1., d);
  // where nothing is hidden both sheets lie together: the front one always wins
  if (uLayer == 1) gl_Position.z += .0009 * (uRange.y - uRange.x) * gl_Position.w;
  gl_Position.z = min(gl_Position.z, gl_Position.w * .99999);
}
`

const fragmentShader = /* glsl */ `
precision highp float;
precision highp int;
#define LIGHTS ${LIGHTS}
uniform sampler2D uA, uB, uFillA, uFillB, uNormal, uFlow;
uniform vec4 uPic;
uniform vec2 uRange, uFrom;
uniform float uMix, uTime, uBlur, uSoft, uFocus, uReveal, uSat, uGrain;
uniform vec3 uGain;
uniform int uLayer, uLightCount;
uniform vec4 uLightAt[LIGHTS];
uniform vec4 uLightColor[LIGHTS];
in vec2 vUv;
in float vD;
out vec4 color;
${NOISE}
float lum(vec3 c) { return dot(c, vec3(.3, .55, .15)); }

vec3 tap(sampler2D t, vec2 uv, float r) {
  vec3 c = texture(t, uv).rgb;
  if (r > .4) {
    float b = log2(1. + r * .8);
    vec2 k = r / uPic.xy;
    c = (texture(t, uv, b).rgb * 2. + texture(t, uv + k * vec2(.7, .3), b).rgb + texture(t, uv + k * vec2(-.3, .7), b).rgb
      + texture(t, uv + k * vec2(-.7, -.3), b).rgb + texture(t, uv + k * vec2(.3, -.7), b).rgb) / 6.;
  }
  return c;
}
vec3 paint(vec2 uv, float r) {
  vec3 c = tap(uA, uv, r);
  if (uMix > .002) c = mix(c, tap(uB, uv, r), uMix);
  return c;
}
// the painting itself lives: water, smoke and clouds stream, cloth and leaves sway, painted fire burns
vec3 alive(vec2 uv, float r) {
  vec4 f = (texture(uFlow, uv) * 255. - 127.) / 127.;
  uv.x += f.z * 26. / uPic.x * (sin(uTime * 1.25 + uv.x * 13. + uv.y * 7.) + .45 * sin(uTime * 2.7 + uv.x * 29. - uv.y * 11.));
  vec3 c;
  if (f.w > .012) {
    // tongues climb: two bent copies of the painted flame, the brighter one is seen
    vec2 at = uv * uPic.xy / mix(46., 88., f.w);
    float up = uTime * mix(2.6, 1.7, f.w);
    vec2 n = vec2(noise(at * vec2(1.2, .7) + vec2(0., up)), noise(at * vec2(.8, .6) + vec2(7., up * 1.3))) * .7
      + vec2(noise(at * 2.3 + vec2(3., up * 2.1)), noise(at * 2.1 + vec2(11., up * 2.4))) * .3 - .5;
    vec2 k = vec2(58., 92.) / uPic.xy * f.w;
    vec3 a = paint(uv + n * k, r), b = paint(uv + vec2(-n.y, .35 - n.x) * k, r);
    c = mix(a, max(a, b), .6);
    c *= 1. + min(f.w * 2., 1.) * .26 * (noise(vec2(uTime * 5.3, uv.x * 34.)) - .45);
  } else if (abs(f.x) + abs(f.y) < .012) c = paint(uv, r);
  else {
    float t = uTime * .3 + noise(uv * 9.) * .35;
    float p = fract(t), q = fract(t + .5);
    vec2 v = f.xy * 210. / uPic.xy;
    c = mix(paint(uv - v * (p - .5), r), paint(uv - v * (q - .5), r), abs(p * 2. - 1.));
  }
  return c;
}

void main() {
  vec4 n = texture(uNormal, vUv);
  float front = smoothstep(.3, .7, n.a);
  if (uLayer == 0 && front < .02) discard;
  float r = uSoft + uBlur * abs(vD - uFocus) / (uRange.y - uRange.x);
  vec3 c = alive(vUv, r);
  if (uLayer == 1) {
    vec3 fill = texture(uFillA, vUv).rgb;
    if (uMix > .002) fill = mix(fill, texture(uFillB, vUv).rgb, uMix);
    c = mix(c, fill, front);
  }

  vec3 at = vec3(vec2(vUv.x * 2. - 1., 1. - vUv.y * 2.) * uPic.zw, -1.) / max(vD, .001);
  vec3 side = normalize(n.rgb * 2. - 1.);
  vec3 glow = vec3(0);
  for (int i = 0; i < LIGHTS; i++) {
    if (i >= uLightCount) break;
    vec3 l = uLightAt[i].xyz - at;
    float k = length(l) / uLightAt[i].w;
    float fall = 1. / (1. + k * k * 5.);
    glow += uLightColor[i].rgb * uLightColor[i].a * fall * fall * (.4 + .6 * max(dot(side, normalize(l)), 0.));
  }
  c = c * (1. + glow) + max(glow, 0.) * .05;

  c = mix(vec3(lum(c)), c, uSat) * uGain;

  if (uReveal < 1.) {
    // golden ink draws the place in the dark, then colour flows out from the light
    vec2 e = 2.2 / uPic.xy;
    float x = lum(texture(uA, vUv + vec2(e.x, 0)).rgb) - lum(texture(uA, vUv - vec2(e.x, 0)).rgb);
    float y = lum(texture(uA, vUv + vec2(0, e.y)).rgb) - lum(texture(uA, vUv - vec2(0, e.y)).rgb);
    float line = smoothstep(.05, .26, length(vec2(x, y)));
    float far = length((vUv - uFrom) * vec2(uPic.x / uPic.y, 1.)) + (fbm(vUv * vec2(9., 6.)) - .5) * .55;
    float drawn = smoothstep(0., .22, uReveal * 2.3 - far);
    float washed = smoothstep(0., .4, uReveal * 2.7 - .75 - far);
    vec3 night = vec3(.045, .036, .034);
    c = mix(night + vec3(.92, .68, .36) * line * drawn * (.55 + .45 * fbm(vUv * 60.)), c, washed);
  }
  c += (hash(gl_FragCoord.xy + floor(uTime * 12.) * 7.13) - .5) * uGrain;
  color = vec4(c, uLayer == 0 ? front : 1.);
}
`

/**
 * A painting with depth: two sheets, things in front and what is behind them. Its size is counted
 * in picture pixels everywhere, exactly as in the source file.
 */
export class Plate {
  constructor(stage, name) {
    this.stage = stage
    this.name = name
    const meta = PLATES[name]
    if (!meta) throw new Error(`No painting "${name}" in world/data/plates.json`)
    this.w = meta.w
    this.h = meta.h
    this.near = meta.near
    this.tan = Math.tan((meta.fov * Math.PI) / 360)
    this.wide = this.tan * (meta.w / meta.h)
    this.grid = null
    this.taken = new Set()
    this.shown = name
    this.flow = new FlowMap(this)

    this.uniforms = {
      uA: { value: dot(12, 9, 8) },
      uB: { value: dot(12, 9, 8) },
      uFillA: { value: dot(12, 9, 8) },
      uFillB: { value: dot(12, 9, 8) },
      uNormal: { value: dot(128, 128, 255, 255) },
      uGrid: { value: dot(0, 0, 0) },
      uFlow: { value: this.flow.texture },
      uPic: { value: new Vector4(this.w, this.h, this.wide, this.tan) },
      uRange: { value: new Vector2(...meta.near) },
      uFrom: { value: new Vector2(0.5, 0.5) },
      uMix: { value: 0 },
      uTime: { value: 0 },
      uBlur: { value: 0 },
      uSoft: { value: 0 },
      uFocus: { value: meta.near[0] },
      uReveal: { value: 1 },
      uSat: { value: 1 },
      uGrain: { value: 0.014 },
      uGain: { value: new Vector3(1, 1, 1) },
      uLightCount: { value: 0 },
      uLightAt: { value: Array.from({ length: LIGHTS }, () => new Vector4(0, 0, 0, 1)) },
      uLightColor: { value: Array.from({ length: LIGHTS }, () => new Vector4()) },
    }
    this.group = new Group()
    this.group.visible = false
    for (const layer of [1, 0]) {
      const material = new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader,
        fragmentShader,
        uniforms: { ...this.uniforms, uLayer: { value: layer } },
        transparent: layer === 0,
      })
      const mesh = new Mesh(geometry(), material)
      mesh.frustumCulled = false
      mesh.renderOrder = layer === 0 ? -9 : -10
      this.group.add(mesh)
    }
  }

  async take(file, how) {
    const url = ART + file
    this.taken.add(url)
    return this.stage.shelf.take(url, how)
  }

  /** Resolves when the place can be shown; the sharp picture arrives a little later by itself. */
  load(variant = this.name) {
    if (this.loading) return this.loading
    this.shown = variant
    this.loading = (async () => {
      const [grid, normal, small] = await Promise.all([
        loadGrid(this.name),
        this.take(`${this.name}-n.webp`, { mip: false }),
        this.take(`${variant}-s.avif`),
      ])
      if (this.gone) return
      const u = this.uniforms
      this.grid = grid
      u.uGrid.value = grid.map
      u.uNormal.value = normal
      u.uA.value = u.uFillA.value = small
      this.group.visible = true
      this.stage.touch(2)
      this.sharp = this.sharpen(variant)
    })()
    this.loading.catch(() => (this.loading = null))
    return this.loading
  }

  async sharpen(variant) {
    const fill = this.take(`${variant}-f.avif`, { mip: false })
    const full = this.stage.level.full ? this.take(`${variant}.avif`) : null
    const u = this.uniforms
    try {
      const f = await fill
      if (!this.gone && this.shown === variant) {
        u.uFillA.value = f
        this.stage.touch(1)
      }
      const a = await full
      if (a && !this.gone && this.shown === variant) {
        u.uA.value = a
        this.stage.touch(1)
      }
    } catch {
      // the small picture is already there
    }
  }

  /** Another hour or season of the same painting, blended over `ms`; `part` keeps it half way. */
  async turn(variant, { ms = 1600, part = 1 } = {}) {
    await this.load()
    if (variant === this.shown && !this.uniforms.uMix.value) return
    const size = this.stage.level.full ? '' : '-s'
    const [a, f] = await Promise.all([
      this.take(`${variant}${size}.avif`),
      this.take(`${variant}-f.avif`, { mip: false }),
    ])
    if (this.gone) return
    const u = this.uniforms
    u.uB.value = a
    u.uFillB.value = f
    const from = u.uMix.value
    await this.stage.tweens.run(ms, (t) => (u.uMix.value = from + (part - from) * t), 'soft')
    if (part < 1 || this.gone) return
    this.shown = variant
    u.uA.value = a
    u.uFillA.value = f
    u.uMix.value = 0
    this.stage.touch(1)
  }

  /** Nearness of the painted surface under a picture pixel. */
  depth(x, y, back = false) {
    if (!this.grid) return this.near[0]
    const { w, h, data } = this.grid
    const u = Math.min(w - 1.001, Math.max(0, (x / this.w) * (w - 1)))
    const v = Math.min(h - 1.001, Math.max(0, (y / this.h) * (h - 1)))
    const i = Math.floor(u)
    const j = Math.floor(v)
    const get = (a, b) => data[(b * w + a) * 4 + (back ? 1 : 0)]
    const p = u - i
    const q = v - j
    const n = (get(i, j) * (1 - p) + get(i + 1, j) * p) * (1 - q) + (get(i, j + 1) * (1 - p) + get(i + 1, j + 1) * p) * q
    return this.near[0] + (n / 255) * (this.near[1] - this.near[0])
  }

  dispose() {
    this.gone = true
    for (const url of this.taken) this.stage.shelf.give(url)
    this.flow.texture.dispose()
    for (const mesh of this.group.children) mesh.material.dispose()
  }
}
