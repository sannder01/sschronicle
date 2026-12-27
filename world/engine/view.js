import { PerspectiveCamera, Scene } from 'three'
import { boxToQuad, clamp, lerp } from './math'
import { Plate } from './plate'

const EDGE = 0.018 // part of the picture that stays outside the window, for a leaning camera
const LEAN = 0.011 // how far near things slide against far ones, in picture widths
const NEAR = 0.02
const FAR = 400

/** A painting seen through a window: the window crops and zooms, the eye moves and gives depth. */
export class View {
  constructor(stage, id, name) {
    this.stage = stage
    this.id = id
    this.plate = new Plate(stage, name)
    this.scene = new Scene()
    this.scene.add(this.plate.group)
    this.camera = new PerspectiveCamera()
    this.fx = new Set()
    this.nodes = new Set()
    this.lights = new Set()
    this.look = { x: 0, y: 0 }
    this.pan = { x: 0, v: 0, to: null }
    this.eye = { x: 0, y: 0, z: 0 }
    this.now = this.solve({})
    this.target = this.now
    this.frustum = { l: -1, r: 1, t: 1, b: -1 }
    this.update()
  }

  get tall() {
    return this.stage.size.w / this.stage.size.h < 0.8
  }

  /**
   * shot: {
   *   rect: [x0, y0, x1, y1] what must be seen, in picture pixels; without it the whole picture
   *   fit: 'contain' | 'cover', pad: [top, right, bottom, left] screen pixels kept free
   *   look: the window follows the pointer, lean: strength of depth, focus: nearness that stands still or [x, y]
   *   close: a big thing before the eyes, on a phone the things of the corners make way for it
   *   blur: depth of field, soft: blur of everything, dim: brightness, frames: stops for a finger, phone: the same for a tall screen
   * }
   */
  solve(shot) {
    const { w: sw, h: sh } = this.stage.size
    const { w, h, near } = this.plate
    const spec = this.tall && shot.phone ? { ...shot, ...shot.phone } : shot
    const [top, right, bottom, left] = spec.pad ?? [0, 0, 0, 0]
    const [x0, y0, x1, y1] = spec.rect ?? [0, 0, w, h]
    const kx = (x1 - x0) / Math.max(40, sw - left - right)
    const ky = (y1 - y0) / Math.max(40, sh - top - bottom)
    const m = EDGE * w
    const fit = spec.fit ?? (spec.rect ? 'contain' : 'cover')
    const k = Math.min(fit === 'contain' ? Math.max(kx, ky) : Math.min(kx, ky), (w - 2 * m) / sw, (h - 2 * m) / sh)
    const ww = k * sw
    const wh = k * sh
    const range = { x: [m + ww / 2, w - m - ww / 2], y: [m + wh / 2, h - m - wh / 2] }
    const focus = Array.isArray(spec.focus)
      ? this.plate.depth(...spec.focus)
      : (spec.focus ?? (spec.rect && fit === 'contain'
          ? this.plate.depth((x0 + x1) / 2, (y0 + y1) / 2)
          : lerp(near[0], near[1], 0.3)))
    return {
      x: clamp((x0 + x1) / 2 - ((left - right) / 2) * k, ...range.x),
      y: clamp((y0 + y1) / 2 - ((top - bottom) / 2) * k, ...range.y),
      w: ww,
      range,
      focus,
      look: (spec.look ?? !spec.rect) ? 1 : 0,
      lean: spec.lean ?? (spec.rect ? LEAN * 0.45 : LEAN),
      push: spec.push ?? 0,
      blur: spec.blur ?? 0,
      soft: spec.soft ?? 0,
      dim: spec.dim ?? 1,
      frames: spec.frames ?? null,
    }
  }

  /** Takes a shot at once, or the part `t` of the way between two of them. */
  set(a, b = a, t = 1) {
    const w = a.w * (b.w / a.w) ** t
    const s = Math.abs(b.w - a.w) < 1 ? t : (w - a.w) / (b.w - a.w)
    this.now = { ...b, w, x: lerp(a.x, b.x, s), y: lerp(a.y, b.y, s) }
    for (const key of ['focus', 'look', 'lean', 'push', 'blur', 'soft', 'dim']) this.now[key] = lerp(a[key], b[key], t)
    this.now.range = {
      x: [lerp(a.range.x[0], b.range.x[0], s), lerp(a.range.x[1], b.range.x[1], s)],
      y: [lerp(a.range.y[0], b.range.y[0], s), lerp(a.range.y[1], b.range.y[1], s)],
    }
  }

  /** The window moves so that this picture column is in the middle: a finger, or keyboard focus. */
  face(x) {
    this.pan.to = clamp(x, ...this.now.range.x) - this.now.x
    this.stage.touch(2)
  }

  drag(dx) {
    const k = this.now.w / this.stage.size.w
    const [a, b] = [this.now.range.x[0] - this.now.x, this.now.range.x[1] - this.now.x]
    const outside = this.pan.x < a || this.pan.x > b
    this.pan.to = null
    this.pan.x -= dx * k * (outside ? 0.35 : 1)
    this.pan.v = 0
    this.stage.touch(2)
  }

  release(v) {
    const k = this.now.w / this.stage.size.w
    this.pan.v = -v * k
    const { frames } = this.now
    if (frames) {
      const at = this.now.x + this.pan.x + this.pan.v * 0.18
      this.face(frames.reduce((best, x) => (Math.abs(x - at) < Math.abs(best - at) ? x : best)))
    }
    this.stage.touch(2)
  }

  step(dt) {
    const still = this.stage.level.key === 'still' || document.documentElement.dataset.motion === 'off'
    if (still) {
      this.look.x = 0
      this.look.y = 0
    } else {
      const { pointer } = this.stage
      const k = 1 - Math.exp(-dt * 3.4)
      this.look.x += (pointer.x - this.look.x) * k
      this.look.y += (pointer.y - this.look.y) * k
      if (Math.abs(pointer.x - this.look.x) < 0.0008) this.look.x = pointer.x
      if (Math.abs(pointer.y - this.look.y) < 0.0008) this.look.y = pointer.y
    }

    const { pan, now } = this
    const [a, b] = [now.range.x[0] - now.x, now.range.x[1] - now.x]
    if (!this.stage.dragging) {
      if (pan.to !== null) {
        if (still) {
          pan.x = pan.to
          pan.to = null
        } else {
          pan.x += (pan.to - pan.x) * (1 - Math.exp(-dt * 9))
          if (Math.abs(pan.to - pan.x) < 0.3) {
            pan.x = pan.to
            pan.to = null
          }
        }
      } else {
        pan.x += pan.v * dt
        pan.v *= Math.exp(-dt * 3.6)
        if (Math.abs(pan.v) < 2) pan.v = 0
        const back = clamp(pan.x, a, b)
        if (back !== pan.x) {
          pan.v *= Math.exp(-dt * 20)
          pan.x += (back - pan.x) * (1 - Math.exp(-dt * 12))
          if (Math.abs(back - pan.x) < 0.3) pan.x = back
        }
      }
    }
    this.update()
    for (const one of this.fx) one.step?.(dt, this.stage.time)
    this.light()
  }

  update() {
    const { now, look, pan, eye, plate, stage } = this
    const { w: sw, h: sh } = stage.size
    const slide = (value, [a, b], v) => (v < 0 ? lerp(value, a, -v) : lerp(value, b, v))
    const inside = (value, [a, b]) => clamp(value, Math.min(a, value), Math.max(b, value))
    const x = inside(slide(now.x, now.range.x, look.x * now.look), now.range.x) + pan.x * now.look
    const y = inside(slide(now.y, now.range.y, look.y * now.look), now.range.y)
    const span = now.range.x[1] - now.range.x[0]
    const swipe = span > 1 ? (pan.x / span) * 1.6 * now.look : 0
    const reach = (now.lean * 2 * plate.wide) / (plate.near[1] - plate.near[0])
    eye.x = (look.x + swipe) * reach
    eye.y = -look.y * reach * 0.55
    eye.z = now.push / plate.near[1]

    const ww = now.w
    const wh = (ww * sh) / sw
    const d = now.focus
    const k = 1 / (1 - eye.z * d)
    const rx = (px) => (((px / plate.w) * 2 - 1) * plate.wide - eye.x * d) * k
    const ry = (py) => ((1 - (py / plate.h) * 2) * plate.tan - eye.y * d) * k
    const f = this.frustum
    f.l = rx(x - ww / 2)
    f.r = rx(x + ww / 2)
    f.t = ry(y - wh / 2)
    f.b = ry(y + wh / 2)
    this.window = { x, y, w: ww, h: wh }
    /** Screen pixels in one picture pixel. */
    this.scale = sw / ww

    const c = this.camera
    c.position.set(eye.x, eye.y, -eye.z)
    c.updateMatrixWorld(true)
    c.projectionMatrix.makePerspective(f.l * NEAR, f.r * NEAR, f.t * NEAR, f.b * NEAR, NEAR, FAR)
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert()

    const u = plate.uniforms
    u.uTime.value = stage.time
    u.uBlur.value = stage.level.soft ? now.blur : 0
    u.uSoft.value = stage.level.soft ? now.soft + stage.haze : 0
    u.uFocus.value = now.focus
    const dim = now.dim * stage.dim
    u.uGain.value.set(dim, dim, dim)
  }

  /** Picture pixel at nearness d → screen pixels. */
  project(x, y, d) {
    const { plate, eye, frustum: f } = this
    const k = 1 / (1 - eye.z * d)
    const rx = (((x / plate.w) * 2 - 1) * plate.wide - eye.x * d) * k
    const ry = ((1 - (y / plate.h) * 2) * plate.tan - eye.y * d) * k
    return [((rx - f.l) / (f.r - f.l)) * this.stage.size.w, ((f.t - ry) / (f.t - f.b)) * this.stage.size.h]
  }

  /** Screen pixels → picture pixels on the plane that stands still. */
  unproject(sx, sy) {
    const { x, y, w, h } = this.window
    return [x - w / 2 + (sx / this.stage.size.w) * w, y - h / 2 + (sy / this.stage.size.h) * h]
  }

  light() {
    const { uLightAt, uLightColor, uLightCount } = this.plate.uniforms
    let n = 0
    const max = Math.min(this.stage.level.lights, uLightAt.value.length)
    for (const one of this.lights) {
      if (n >= max) break
      const strength = one.power * one.flicker(this.stage.time)
      if (Math.abs(strength) < 0.004) continue
      const [x, y] = one.at
      const d = one.near ?? this.plate.depth(x, y) + 0.04
      const { wide, tan, w, h } = this.plate
      uLightAt.value[n].set(
        (((x / w) * 2 - 1) * wide) / d,
        ((1 - (y / h) * 2) * tan) / d,
        -1 / d,
        ((one.reach / w) * 2 * wide) / d,
      )
      uLightColor.value[n].set(one.color[0], one.color[1], one.color[2], strength)
      n++
    }
    uLightCount.value = n
  }

  measure() {
    for (const node of this.nodes) node.measure()
  }

  place(crisp) {
    for (const node of this.nodes) node.place(crisp)
  }

  dispose() {
    for (const one of this.fx) one.dispose?.()
    this.fx.clear()
    this.plate.dispose()
  }
}

/** An HTML element that stands in the painting. */
export class Node {
  /**
   * spec: one of
   *   rect: [x0, y0, x1, y1]        a flat place that faces the viewer
   *   quad: [[x, y] x 4]            a place in perspective: top left, top right, bottom right, bottom left
   *   at: [x, y], size: [w, h], origin: [0.5, 1]   a thing standing at a point
   *   at: [x, y]                    a point, the element keeps its own size
   * near: nearness, by default that of the painted surface; lift: added to it
   */
  constructor(view, element, spec) {
    this.view = view
    this.element = element
    this.on = true
    this.last = ''
    this.set(spec)
  }

  set(spec) {
    this.spec = spec
    if (spec.at && spec.size) {
      const [ox, oy] = spec.origin ?? [0.5, 1]
      const [x, y] = spec.at
      const [w, h] = spec.size
      this.rect = [x - w * ox, y - h * oy, x + w * (1 - ox), y + h * (1 - oy)]
    } else this.rect = spec.rect ?? null
    this.nears = null
    this.measure()
    this.place(true)
  }

  near(i = 0) {
    if (!this.nears) {
      const { spec, rect } = this
      const { plate } = this.view
      const lift = spec.lift ?? 0
      const own = (x, y) => (spec.near ?? plate.depth(x, y)) + lift
      const nears = spec.quad
        ? spec.quad.map(([x, y], n) => (Array.isArray(spec.near) ? spec.near[n] + lift : own(x, y)))
        : [spec.at ? own(...spec.at) : own((rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2)]
      if (!plate.grid && spec.near === undefined) return nears[i] ?? nears[0]
      this.nears = nears
    }
    return this.nears[i] ?? this.nears[0]
  }

  /** Real size on the screen for the shot the camera is going to: text is laid out once and stays sharp. */
  measure() {
    const { spec, rect, element, view } = this
    const s = view.stage.size.w / view.target.w
    this.scale = s
    if (rect) {
      this.w = Math.max(1, Math.round((rect[2] - rect[0]) * s))
      this.h = Math.max(1, Math.round((rect[3] - rect[1]) * s))
    } else if (spec.quad) {
      const [a, b, c, d] = spec.quad
      const size = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1])
      const k = s * (spec.dense ?? 1)
      this.w = spec.box?.[0] ?? Math.round(Math.max(size(a, b), size(d, c)) * k)
      this.h = spec.box?.[1] ?? Math.round(Math.max(size(a, d), size(b, c)) * k)
    } else this.w = this.h = 0
    if (this.w) {
      element.style.width = `${this.w}px`
      element.style.height = `${this.h}px`
    }
    element.style.setProperty('--s', s.toFixed(4))
  }

  place(crisp) {
    if (!this.on) return
    const { rect, spec, view } = this
    let next
    if (rect) {
      const d = this.near()
      const [x0, y0] = view.project(rect[0], rect[1], d)
      const [x1, y1] = view.project(rect[2], rect[3], d)
      const kx = (x1 - x0) / this.w
      const ky = (y1 - y0) / this.h
      const round = crisp ? view.stage.dpr : 20
      const x = Math.round(x0 * round) / round
      const y = Math.round(y0 * round) / round
      next = `translate(${x}px,${y}px)`
      if (Math.abs(kx - 1) > 0.004 || Math.abs(ky - 1) > 0.004) next += ` scale(${kx.toFixed(4)},${ky.toFixed(4)})`
    } else if (spec.quad) {
      next = boxToQuad(
        this.w,
        this.h,
        spec.quad.map(([x, y], i) => view.project(x, y, this.near(i))),
      )
    } else {
      const [x, y] = view.project(...spec.at, this.near())
      const round = crisp ? view.stage.dpr : 20
      next = `translate(${Math.round(x * round) / round}px,${Math.round(y * round) / round}px)`
    }
    if (next === this.last) return
    this.last = next
    this.element.style.transform = next
  }
}
