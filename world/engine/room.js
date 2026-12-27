import { ease, smooth } from './math'
import { View } from './view'

/**
 * A place: one or several paintings and the shots the camera takes of them.
 * Shots of one painting are joined by a flight, shots of different ones melt into each other.
 */
export class Room {
  constructor(stage, { id, shots, start }) {
    this.stage = stage
    this.id = id
    this.shots = shots
    this.shot = start
    this.views = new Map()
    this.listeners = new Set()
    this.flights = new Set()
  }

  subscribe = (fn) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  emit() {
    for (const fn of this.listeners) fn()
    this.stage.emit('shot', this)
    this.stage.touch(2)
  }

  /** The place is on the screen: things that wait for a viewer may begin. */
  arrive() {
    this.arrived = true
    this.emit()
  }

  add(id, name) {
    let view = this.views.get(id)
    if (view && view.plate.name !== name) {
      view.dispose()
      view = null
    }
    if (!view) {
      view = new View(this.stage, id, name)
      view.shot = Object.keys(this.shots).find((key) => this.plateOf(key) === id) ?? this.shot
      if (this.plateOf(this.shot) === id) view.shot = this.shot
      view.target = view.solve(this.shots[view.shot] ?? {})
      view.set(view.target)
      this.views.set(id, view)
    }
    return view
  }

  remove(id) {
    this.views.get(id)?.dispose()
    this.views.delete(id)
  }

  plateOf(shot) {
    return this.shots[shot]?.plate ?? this.views.keys().next().value ?? null
  }

  /** The painting that is looked at now. */
  get before() {
    return this.seen ?? this.view
  }

  get view() {
    return this.views.get(this.plateOf(this.shot)) ?? this.views.values().next().value
  }

  /** Loads a painting and puts the camera and the things in it to their places. */
  async load(view, variant) {
    await view.plate.load(variant ?? view.variant)
    if (view.settled) return
    await this.stage.warm(view.scene, view.camera)
    if (view.settled || this.gone) return
    view.settled = true
    this.settle(view)
  }

  settle(view) {
    view.target = view.solve(this.shots[view.shot] ?? {})
    view.set(view.target)
    view.update()
    for (const node of view.nodes) node.nears = null
    view.measure()
    view.place(true)
    view.mark = ''
    this.stage.touch(2)
  }

  /** Resolves when the place can be shown. */
  async open() {
    await this.load(this.view)
  }

  /** The other paintings, one after another, while nothing else is going on. */
  async rest() {
    if (this.stage.level.key === 'still') return
    for (const view of [...this.views.values()]) {
      if (this.gone) return
      await view.plate.sharp
      await this.load(view).catch(() => {})
    }
  }

  resize() {
    for (const view of this.views.values()) this.settle(view)
  }

  /** Finishes every flight now: a click means "I have seen it, go on". */
  skip() {
    for (const flight of [...this.flights]) flight.finish()
  }

  fly(ms, step, curve) {
    const flight = this.stage.tweens.run(ms, step, curve)
    this.flights.add(flight)
    return flight.then(() => this.flights.delete(flight))
  }

  /**
   * Takes another shot. ms: length, style: how different paintings melt ('wash' | 'fade' | 'ring').
   * A shot of another painting may name its `door`: { roomPlate: [x0, y0, x1, y1] }, the part of
   * that painting it grows out of.
   */
  async go(name, { ms, style = 'wash', at, rim } = {}) {
    const to = this.shots[name]
    if (!to || name === this.shot) return
    const from = this.shots[this.shot]
    const a = this.seen ?? this.view
    const ticket = (this.ticket = {})
    this.skip()
    this.shot = name
    const b = this.view
    // while the next painting is on its way, the old one stays with everything in it
    this.seen = a === b ? null : a
    b.shot = name
    b.target = b.solve(to)
    this.ms = this.stage.tweens.still() ? 0 : (ms ?? to.ms ?? (a === b ? 850 : 1050))
    this.emit()
    b.measure()
    if (a === b) {
      const start = { ...a.now, x: a.now.x + a.pan.x * a.now.look }
      if (!b.target.look) a.pan.x = a.pan.v = 0
      a.pan.to = null
      await this.fly(this.ms, (t) => a.set(start, b.target, t))
      return
    }

    const into = to.door?.[a.id]
    const out = from.door?.[b.id]
    const start = a.now
    const goal = b.target
    const near = into ? a.solve({ rect: into, fit: 'contain' }) : { ...start, w: start.w * (out ? 1.1 : 0.94) }
    near.look = 0
    const half = this.fly(this.ms * 0.72, (t) => a.set(start, near, t * 0.92), 'in')
    await Promise.all([this.load(b), this.fly(this.ms * 0.3, () => {})])
    if (this.ticket !== ticket) return
    this.seen = null
    this.emit()
    b.target = b.solve(to)
    b.measure()
    b.pan.x = b.pan.v = 0
    const far = out ? b.solve({ rect: out, fit: 'contain' }) : { ...goal, w: goal.w * 1.14 }
    const cross = this.stage.cross(a, b, {
      ms: this.ms * 0.68,
      style,
      at,
      rim,
      lead: (t) => b.set(far, b.target, ease.out(smooth(0, 1, t))),
    })
    this.flights.add({ finish: () => this.stage.crossing?.flight?.finish() })
    await Promise.all([half, cross])
    this.flights.clear()
  }

  step(dt) {
    const { crossing } = this.stage
    for (const view of this.views.values()) {
      if (!view.settled) continue
      if (view !== this.view && view !== this.seen && view !== crossing?.from && view !== crossing?.to) continue
      view.step(dt)
      const { x, y, w } = view.window
      const mark = `${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${view.eye.x.toFixed(5)} ${view.eye.y.toFixed(5)} ${view.eye.z.toFixed(5)}`
      const still = mark === view.mark
      if (!still || !view.crisp) view.place(still)
      view.crisp = still
      view.mark = mark
    }
  }

  dispose() {
    this.gone = true
    for (const view of this.views.values()) view.dispose()
    this.views.clear()
    this.listeners.clear()
  }
}
