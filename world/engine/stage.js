import { LinearSRGBColorSpace, Mesh, NoColorSpace, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, AddEquation, GLSL3 } from 'three'
import { Shelf } from './assets'
import { NOISE } from './glsl'
import { clamp } from './math'
import { Tweens } from './tween'

/** What the picture costs. The stage picks a level by itself and goes down when frames are late. */
export const LEVELS = [
  { key: 'low', dpr: 0.9, fps: 30, motes: 0.35, lights: 2, soft: false, full: false },
  { key: 'mid', dpr: 1.3, fps: 60, motes: 0.7, lights: 4, soft: true, full: true },
  { key: 'high', dpr: 2, fps: 0, motes: 1, lights: 6, soft: true, full: true },
]
const STILL = { key: 'still', dpr: 0.5, fps: 4, motes: 0, lights: 1, soft: false, full: false }

const veilShader = /* glsl */ `
precision highp float;
uniform sampler2D uNext;
uniform float uT, uTime, uAspect;
uniform vec2 uAt;
uniform vec3 uRim;
uniform int uStyle;
in vec2 vUv;
out vec4 color;
${NOISE}
void main() {
  vec3 next = texture(uNext, vUv).rgb;
  if (uStyle == 0) { color = vec4(next * uT, uT); return; }
  vec2 p = (vUv - uAt) * vec2(uAspect, 1.);
  float far = length(p);
  if (uStyle == 1) {
    // wet paint: the new picture soaks through from the middle
    float edge = uT * 1.9 - far * .55 - (fbm(vUv * vec2(6. * uAspect, 6.)) - .5) * .9;
    float a = smoothstep(.12, .5, edge);
    color = vec4(next * a, a);
    return;
  }
  // a ring of light: the other place is already seen inside it
  float turn = atan(p.y, p.x);
  float torn = (fbm(vec2(turn * 2.2, uTime * 1.4)) - .5) * .11 + (fbm(vec2(turn * 7., uTime * 3.)) - .5) * .035;
  float reach = uT * (length(vec2(uAspect, 1.)) + .16);
  float d = reach - far + torn * smoothstep(0., .22, uT);
  float a = smoothstep(0., .012, d);
  float rim = exp(-abs(d) * 46.) + .42 * exp(-abs(d) * 11.);
  float spark = step(.985, hash(floor(vUv * vec2(190. * uAspect, 190.)) + floor(uTime * 14.))) * exp(-abs(d + .03) * 17.);
  vec3 light = (uRim * rim + vec3(1.) * pow(rim, 4.) * .5 + uRim * spark * 1.6) * smoothstep(0., .06, uT) * (1. - smoothstep(.86, 1., uT));
  color = vec4(next * a + light, a);
}
`

const STYLES = { fade: 0, wash: 1, ring: 2 }

/** The one canvas of the new world. Rooms come and go, the canvas and the clock stay. */
export class Stage {
  constructor(canvas, { level = 'auto', onLevel } = {}) {
    this.canvas = canvas
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    })
    this.renderer.autoClear = false
    // colours are never converted, and so one set of shaders serves the screen and the buffer of a crossing
    this.renderer.outputColorSpace = LinearSRGBColorSpace
    this.renderer.debug.checkShaderErrors = process.env.NODE_ENV !== 'production'
    this.renderer.setClearColor(0x0b0908, 1)
    this.shelf = new Shelf(this.renderer)
    this.tweens = new Tweens()
    this.tweens.still = () => document.hidden || document.documentElement.dataset.motion === 'off' || this.level === STILL
    this.tweens.onStep = () => this.touch(1)
    this.size = { w: 1, h: 1 }
    this.dpr = 1
    this.time = 0
    this.haze = 0 // blur of the whole place while a spell is open
    this.dim = 1
    this.pointer = { x: 0, y: 0 }
    this.dragging = false
    this.rooms = []
    this.crossing = null
    this.late = []
    this.fps = 0
    this.events = new Map()
    this.onLevel = onLevel

    this.soft = this.software()
    this.setLevel(level)

    this.veil = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy * 2., 0., 1.); }',
      fragmentShader: veilShader,
      uniforms: {
        uNext: { value: null },
        uT: { value: 0 },
        uTime: { value: 0 },
        uAspect: { value: 1 },
        uAt: { value: new Vector2(0.5, 0.5) },
        uRim: { value: new Vector3(1, 0.78, 0.42) },
        uStyle: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    })
    this.veilScene = new Scene()
    const quad = new Mesh(new PlaneGeometry(1, 1), this.veil)
    quad.frustumCulled = false
    this.veilScene.add(quad)
    this.veilCamera = new OrthographicCamera()

    this.warm(this.veilScene, this.veilCamera)

    this.resize()
    canvas.addEventListener('webglcontextlost', this.lost)
    canvas.addEventListener('webglcontextrestored', this.restored)
    this.raf = requestAnimationFrame(this.frame)
  }

  on(name, fn) {
    if (!this.events.has(name)) this.events.set(name, new Set())
    this.events.get(name).add(fn)
    return () => this.events.get(name).delete(fn)
  }

  emit(name, value) {
    for (const fn of this.events.get(name) ?? []) fn(value)
  }

  lost = (event) => {
    event.preventDefault()
    this.dead = true
    this.emit('lost')
  }

  restored = () => {
    this.emit('restored')
  }

  software() {
    const gl = this.renderer.getContext()
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
    this.gpu = name
    return /swiftshader|llvmpipe|software|basic render/i.test(name)
  }

  /** 'auto', 'low', 'mid', 'high' or 'still' (one drawing for every change, for machines without a video card). */
  setLevel(choice) {
    this.auto = choice === 'auto'
    let next = LEVELS.find((l) => l.key === choice)
    if (choice === 'still' || (this.auto && this.soft)) next = STILL
    if (!next) {
      const weak = (navigator.hardwareConcurrency ?? 8) <= 4 || (navigator.deviceMemory ?? 8) <= 4
      const touch = matchMedia('(pointer: coarse)').matches
      next = LEVELS[weak && !touch ? 0 : touch || weak ? 1 : 2]
    }
    this.useLevel(next)
  }

  useLevel(level) {
    if (this.level === level) return
    this.level = level
    this.late.length = 0
    if (this.rooms) this.resize()
    this.onLevel?.(level)
    this.emit('level', level)
  }

  touch(frames = 2) {
    this.dirty = Math.max(this.dirty || 0, frames)
  }

  resize = () => {
    const w = Math.max(1, window.innerWidth)
    const h = Math.max(1, window.innerHeight)
    // a sharper picture than the painting itself is wasted work
    const dpr = Math.min(window.devicePixelRatio || 1, this.level.dpr, 2880 / Math.max(w, h * 1.4))
    this.size = { w, h }
    this.dpr = window.devicePixelRatio || 1
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(w, h, false)
    this.target?.dispose()
    this.target = null
    for (const room of this.rooms) room.resize()
    this.emit('size', this.size)
    this.touch(2)
  }

  /**
   * Makes the shaders of a scene in the background. At their first use a driver would hold the picture
   * for a fifth of a second for each of them.
   */
  async warm(scene, camera) {
    if (!this.dead) await this.renderer.compileAsync(scene, camera).catch(() => {})
  }

  buffer() {
    if (!this.target) {
      const size = this.renderer.getDrawingBufferSize(new Vector2())
      this.target = new WebGLRenderTarget(size.x, size.y, { colorSpace: NoColorSpace, generateMipmaps: false })
    }
    return this.target
  }

  get room() {
    return this.rooms[this.rooms.length - 1] ?? null
  }

  /**
   * Shows a view over the one on the screen. style: 'ring' | 'wash' | 'fade', at: screen part 0..1,
   * lead: called with the progress for whatever moves along (cameras, HTML).
   */
  cross(from, to, { ms = 1000, style = 'ring', at = [0.5, 0.5], rim, lead } = {}) {
    this.crossing?.flight?.finish()
    const crossing = { from, to, t: 0, style }
    this.crossing = crossing
    const u = this.veil.uniforms
    u.uStyle.value = STYLES[style] ?? 0
    u.uAt.value.set(at[0], 1 - at[1])
    if (rim) u.uRim.value.set(...rim)
    this.touch(2)
    crossing.flight = this.tweens.run(
      ms,
      (t) => {
        crossing.t = t
        lead?.(t)
      },
      'linear',
    )
    return crossing.flight.then(() => {
      if (this.crossing === crossing) this.crossing = null
      this.touch(2)
    })
  }

  frame = (now) => {
    this.raf = requestAnimationFrame(this.frame)
    if (document.hidden || this.dead) return
    const still = this.level === STILL
    if (
      still &&
      !this.dirty &&
      !this.crossing &&
      !this.tweens.list.size &&
      !this.dragging &&
      !this.rooms.some((r) => r.view && (r.view.pan.v || r.view.pan.to !== null))
    )
      return
    const passed = now - (this.last ?? now)
    const typing = this.typing && !this.crossing && !this.tweens.list.size
    const cap = typing ? 30 : this.level.fps
    if (this.last && cap && !still && passed < 1000 / cap - 2) return
    if (still && this.last && passed < 80) return
    this.last = now
    const dt = clamp(passed / 1000, 0, 0.1)
    this.pace(passed)
    const off = document.documentElement.dataset.motion === 'off'
    if (!off && !still) this.time += dt
    this.tweens.tick(now)
    for (const room of this.rooms) room.step(dt)
    this.draw()
    if (still && this.dirty > 0) this.dirty--
    this.emit('frame', this.time)
  }

  draw() {
    const { renderer, crossing } = this
    const view = crossing?.from ?? this.room?.before
    renderer.setRenderTarget(null)
    renderer.clear()
    if (view) renderer.render(view.scene, view.camera)
    if (crossing) {
      const target = this.buffer()
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(crossing.to.scene, crossing.to.camera)
      renderer.setRenderTarget(null)
      const u = this.veil.uniforms
      u.uNext.value = target.texture
      u.uT.value = crossing.style === 'ring' ? crossing.t ** 1.7 : crossing.t
      u.uTime.value = this.time
      u.uAspect.value = this.size.w / this.size.h
      renderer.render(this.veilScene, this.veilCamera)
    }
  }

  /** Counts frames and lowers the level when the machine does not keep up. */
  pace(passed) {
    if (passed <= 0 || passed > 400) return
    this.late.push(passed)
    if (this.late.length < 80) return
    const sorted = [...this.late].sort((a, b) => a - b)
    const middle = sorted[40]
    this.late.length = 0
    this.fps = Math.round(1000 / middle)
    this.emit('fps', this.fps)
    if (!this.auto || this.typing || this.level === STILL || !this.settled) return
    const i = LEVELS.indexOf(this.level)
    if (i > 0 && middle > 23) this.useLevel(LEVELS[i - 1])
  }

  /** Mouse: the head turns after the pointer. Finger: the room is dragged. */
  listen(root) {
    let hold = null
    const move = (event) => {
      if (event.pointerType === 'mouse') {
        this.pointer.x = clamp((event.clientX / this.size.w) * 2 - 1, -1, 1)
        this.pointer.y = clamp((event.clientY / this.size.h) * 2 - 1, -1, 1)
        return
      }
      if (!hold || hold.id !== event.pointerId) return
      const dx = event.clientX - hold.x
      const dy = event.clientY - hold.y
      if (!hold.active) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) hold = null
        else if (Math.abs(dx) > 9) {
          hold.active = true
          this.dragging = true
          hold.x = event.clientX
          root.setPointerCapture?.(event.pointerId)
        }
        return
      }
      this.room?.view.drag(dx)
      hold.path.push([event.timeStamp, event.clientX])
      if (hold.path.length > 6) hold.path.shift()
      hold.x = event.clientX
      hold.y = event.clientY
    }
    const down = (event) => {
      if (event.pointerType === 'mouse' || !event.isPrimary) return
      const view = this.room?.view
      if (!view || !view.now.look || this.crossing) return
      if (event.target.closest?.('[data-still], input, textarea, select, [contenteditable="true"]')) return
      hold = { id: event.pointerId, x: event.clientX, y: event.clientY, path: [], active: false }
      view.pan.v = 0
    }
    const up = (event) => {
      if (!hold || hold.id !== event.pointerId) return
      if (hold.active) {
        this.dragging = false
        const [first] = hold.path
        const last = hold.path[hold.path.length - 1]
        const quick = last && event.timeStamp - last[0] < 80 && last[0] > first[0]
        this.room?.view.release(quick ? ((last[1] - first[1]) / (last[0] - first[0])) * 1000 : 0)
        // the finger dragged the room, it did not press what was under it
        const eat = (click) => {
          click.stopPropagation()
          click.preventDefault()
        }
        root.addEventListener('click', eat, { capture: true, once: true })
        setTimeout(() => root.removeEventListener('click', eat, { capture: true }), 60)
      }
      hold = null
    }
    const leave = () => {
      this.pointer.x = 0
      this.pointer.y = 0
    }
    const focus = () => {
      const a = document.activeElement
      this.typing = !!a && (a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName))
    }
    root.addEventListener('pointermove', move)
    root.addEventListener('pointerdown', down)
    root.addEventListener('pointerup', up)
    root.addEventListener('pointercancel', up)
    document.documentElement.addEventListener('mouseleave', leave)
    document.addEventListener('focusin', focus)
    document.addEventListener('focusout', focus)
    window.addEventListener('resize', this.resize)
    return () => {
      root.removeEventListener('pointermove', move)
      root.removeEventListener('pointerdown', down)
      root.removeEventListener('pointerup', up)
      root.removeEventListener('pointercancel', up)
      document.documentElement.removeEventListener('mouseleave', leave)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('focusout', focus)
      window.removeEventListener('resize', this.resize)
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.canvas.removeEventListener('webglcontextlost', this.lost)
    this.canvas.removeEventListener('webglcontextrestored', this.restored)
    this.shelf.clear()
    this.target?.dispose()
    this.renderer.dispose()
  }
}
