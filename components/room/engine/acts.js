// What the hero can do in the room: sit down at the computer, sit down with the diary, look out of
// the window. An act is a short film: he walks up, the thing answers, the camera comes close, and
// then the page takes over (the site on the monitor, the pages of the diary, the yard).
// Phases of an act: 'going', 'here', 'leaving'.
import * as THREE from 'three'
import { isSingle, lens, lensShut } from '../diary/lens.js'
import { at } from './baked.js'

const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  soft = (x) => x * x * (3 - 2 * x),
  WINDOW = {
    reach: 0.75,
    door: [0.64, 3.82], // near this point the window can be opened
    stand: [0.86, 3.55], // the door swings in front of him, not through him
    out: [0.63, 4.66, 1.52], // the eyes behind the frame
    over: [0.64, 3.5, 1.56], // the way there goes over his shoulder
    look: [-0.35, 24, -5.2],
    fov: 50,
  }

export class Acts {
  constructor({ views, ...all }) {
    Object.assign(this, all)
    this.key = null
    this.phase = ''
    this.time = 0
    this.close = null
    this.lean = { yaw: 0, pitch: 0 }
    // the page a narrow window shows (0 left, 1 right) and how far the picture is moved up
    this.reading = { side: 1, pan: 0, to: { side: 1, pan: 0 } }
    Object.assign(views, {
      screen: () => this.screenView(),
      book: () => this.bookView(),
      out: () => this.outView(),
    })
  }

  /** An old file of the room knows nothing of its seats, its book or its window. */
  can(key) {
    if (key === 'window') return !!this.sash && !!this.outside && !this.outside.failed
    return !!this.seats?.has(key) && !!this.frames[key === 'pc' ? 'screen' : 'book']
  }

  /** What is near enough to be used. */
  near() {
    if (this.key) return null
    const { p } = this.player,
      seat = this.seats?.near()
    if (seat && this.can(seat.key)) return seat.key
    if (!this.can('window')) return null
    const [x, y] = WINDOW.door
    return Math.hypot(p.x - x, -p.z - y) < WINDOW.reach ? 'window' : null
  }

  say(phase) {
    this.phase = phase
    this.time = 0
    this.onScene?.({ key: this.key, phase })
  }

  /** `from` is the view to come back to. `walk`: he stands near the thing and goes to it himself. */
  begin(key, from, walk) {
    if (this.key || !this.can(key)) return false
    this.key = key
    this.from = from
    this.flown = false
    this.done = false
    if (key !== 'window') {
      if (walk) this.seats.sit(key)
      else this.seats.jump(key)
    } else {
      this.player.busy = true
      this.step = walk ? 'walk' : 'open'
      if (!walk) this.player.place(WINDOW.stand[0], WINDOW.stand[1], Math.PI)
    }
    this.say('going')
    if (key !== 'window' && (!walk || this.player.first)) this.fly()
    return true
  }

  fly() {
    if (this.flown) return
    this.flown = true
    this.setView({ pc: 'screen', diary: 'book', window: 'out' }[this.key])
  }

  leave() {
    if (!this.key || this.phase === 'leaving') return
    if (this.key === 'window') this.step = 'back'
    this.say('leaving')
    if (this.key !== 'diary') this.back()
  }

  back() {
    this.setView(this.from)
    if (this.key !== 'window') this.seats.stand()
  }

  end() {
    this.phase = ''
    this.key = null
    this.onScene?.(null)
  }

  /** `arrived`: the camera has finished its flight. */
  update(dt, arrived) {
    this.time += dt
    this.seats?.update(dt)
    const near = this.near()
    if (near !== this.close) this.onNear?.((this.close = near))
    if (!this.key) return
    if (this.key === 'window') return this.lookOut(dt, arrived)
    const { diary, seats, phase } = this,
      leaf = this.motion ? dt : 9 // without animations the book is open at once
    if (phase === 'going') {
      if (seats.phase === 'swing' || seats.phase === 'sat') this.fly()
      if (this.flown && arrived && seats.phase === 'sat') {
        if (this.key === 'diary' && diary && !diary.show(1, leaf)) return
        this.say('here')
      }
    } else if (phase === 'leaving') {
      if (this.key === 'diary' && !this.done) {
        if (diary && !diary.show(0, leaf)) return
        this.done = true
        this.back()
      }
      if (seats.phase === 'free' && arrived) this.end()
    }
  }

  lookOut(dt, arrived) {
    const { player, sash } = this,
      [x, y] = WINDOW.stand,
      open = (to, speed) => {
        const now = sash.open + clamp(to - sash.open, -dt * speed, dt * speed)
        sash.setDoor(now)
        return now === to
      }
    if (this.step === 'walk') {
      if (player.walk(dt, x, -y) || this.time > 4) this.step = 'turn'
    } else if (this.step === 'turn') {
      if (player.turn(dt, Math.PI) || this.time > 6) this.step = 'open'
    } else if (this.step === 'open') {
      open(1, 1.15)
      // the yard may still be on its way: he waits for it at the open window
      if (this.outside.failed) this.leave()
      else if (!this.flown) {
        if (this.outside.yard && sash.open > 0.45) this.fly()
      } else if (sash.open === 1 && arrived) {
        this.step = 'here'
        this.say('here')
      }
    } else if (this.step === 'back' && arrived) {
      if (open(0, 1.4)) {
        this.outside.yard?.restore()
        player.busy = false
        this.end()
      }
    }
  }

  // ---- where the camera goes
  /** The part of the window's height that the picture of the monitor takes. */
  screenPart() {
    const { w, h } = this.frames.screen
    // on a narrow window the sides of the monitor go out of sight: the site is easier to read so
    return Math.min(0.955, (1.12 * (innerWidth / innerHeight) * h) / w)
  }

  /** Right in front of the monitor: its picture is a rectangle without perspective. */
  screenView() {
    const { screen } = this.frames,
      fov = 30,
      far = screen.h / (2 * Math.tan((fov * Math.PI) / 360) * this.screenPart())
    return {
      p: screen.centre.clone().addScaledVector(screen.normal, far),
      q: basis(screen.right, screen.up, screen.normal),
      fov,
      ms: 1500,
    }
  }

  /** The picture of the monitor in the pixels of the window, when the camera is before it. */
  screenBox() {
    const { screen } = this.frames,
      h = innerHeight * this.screenPart(),
      w = (h * screen.w) / screen.h
    return { x: (innerWidth - w) / 2, y: (innerHeight - h) / 2, w, h }
  }

  /**
   * From the side of the reader: the shut book from the chair (`k` is 0), the open one from above
   * it (1).
   */
  bookView(k = soft(this.diary?.k ?? 1)) {
    const { book } = this.frames,
      { side, pan } = this.reading,
      [w, h] = [innerWidth, innerHeight],
      open = lens(w, h, book.page),
      shut = lensShut(w, h, book.page),
      mix = (name) => shut[name] + (open[name] - shut[name]) * k,
      [far, tilt] = [mix('far'), mix('tilt')],
      [s, c] = [Math.sin(tilt), Math.cos(tilt)],
      out = book.normal.clone().multiplyScalar(c).addScaledVector(book.up, -s),
      up = book.normal.clone().multiplyScalar(s).addScaledVector(book.up, c),
      // on a narrow window one page is read
      aside = isSingle(w, h) ? (side - 0.5) * book.page.w : 0,
      pixel = (2 * far * Math.tan((open.fov * Math.PI) / 360)) / h
    return {
      p: book.fold
        .clone()
        .addScaledVector(book.right, aside)
        .lerp(book.shut, 1 - k)
        .addScaledVector(out, far)
        .addScaledVector(up, mix('lift') - pan * pixel),
      q: basis(book.right, up, out),
      fov: open.fov,
      ms: 1500,
    }
  }

  /** The other page, or the picture moved up by `pan` pixels: the camera slides there. */
  read({ side, pan }, now = !this.motion) {
    const { to } = this.reading
    Object.assign(to, { side: side ?? to.side, pan: pan ?? to.pan })
    if (now) Object.assign(this.reading, to)
  }

  /** One step of that slide; false when it is over. */
  slide(dt) {
    const { reading } = this,
      { to } = reading
    if (reading.side === to.side && reading.pan === to.pan) return false
    const k = 1 - Math.exp(-dt * 11),
      go = (name, near) => {
        const left = to[name] - reading[name]
        reading[name] = Math.abs(left) < near ? to[name] : reading[name] + left * k
      }
    go('side', 0.0008)
    go('pan', 0.3)
    return true
  }

  outFov() {
    return WINDOW.fov * (innerWidth < innerHeight ? 1.3 : 1)
  }

  outView() {
    const p = at(...WINDOW.out)
    this.lean = { yaw: 0, pitch: 0 }
    return {
      p,
      q: new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(p, at(...WINDOW.look), new THREE.Vector3(0, 1, 0)),
      ),
      fov: this.outFov(),
      over: at(...WINDOW.over),
      ms: 1700,
    }
  }

  /** The head turns in the opening: writes the place and the direction of the camera. */
  leanOut(camera) {
    const { yaw, pitch } = this.lean,
      p = at(...WINDOW.out),
      to = at(...WINDOW.look).sub(p),
      base = Math.atan2(-to.x, -to.z),
      down = Math.atan2(to.y, Math.hypot(to.x, to.z))
    camera.position.copy(p)
    camera.position.x -= Math.sin(yaw) * 0.16
    camera.quaternion.setFromEuler(new THREE.Euler(down + pitch, base + yaw, 0, 'YXZ'))
  }

  turnHead(dx, dy) {
    this.lean.yaw = clamp(this.lean.yaw + dx, -0.95, 0.95)
    this.lean.pitch = clamp(this.lean.pitch + dy, -0.55, 0.62)
  }

  /** A snowball to the point of the window, told in -1..1: it flies in an arc and lands there. */
  throwBall(camera, x, y) {
    const { yard } = this.outside
    if (!yard) return
    const eye = camera.position,
      ray = new THREE.Vector3(x, y, 0.5).unproject(camera).sub(eye).normalize(),
      hand = new THREE.Vector3(0.2, -0.16, -0.35).applyQuaternion(camera.quaternion).add(eye),
      // a headlight is small from the third floor: a throw close by counts as aimed at it
      lamp = yard.lights.find(({ position, broken }) => {
        const along = position.clone().sub(eye).dot(ray)
        return (
          !broken &&
          along > 0 &&
          position.distanceTo(eye.clone().addScaledVector(ray, along)) < 0.45
        )
      }),
      far = Math.min(28, ray.y < 0 ? (GROUND - eye.y) / ray.y : 28)
    yard.throwBall(hand, lob(hand, lamp?.position || eye.clone().addScaledVector(ray, far)))
  }
}

// the snow of the yard lies about this far below the floor of the room
const GROUND = -6.9,
  BALL = { speed: 17, drag: 0.085, fall: 9.81 }

/** Which way to throw from `from`, so that the arc of the ball passes through `to`. */
function lob(from, to) {
  const { speed, drag, fall } = BALL,
    way = Math.hypot(to.x - from.x, to.z - from.z),
    aim = to.clone(),
    dir = new THREE.Vector3()
  for (let n = 0; n < 7; n++) {
    dir.subVectors(aim, from).normalize()
    const share = (way * drag) / (Math.hypot(dir.x, dir.z) * speed)
    if (share >= 0.9) break
    const time = -Math.log(1 - share) / drag
    aim.y += to.y - from.y - ((dir.y * speed + fall / drag) * share - fall * time) / drag
  }
  return dir
}

const basis = (right, up, normal) =>
  new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal))

/** The rectangle of a flat sheet in the room: its middle, its axes and its size. */
export function sheetFrame(mesh) {
  mesh.updateWorldMatrix(true, false)
  const { attributes, index } = mesh.geometry,
    { position } = attributes,
    points = Array.from({ length: position.count }, (_, i) =>
      new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld),
    ),
    [a, b, c] = [0, 1, 2].map((i) => points[index ? index.getX(i) : i]),
    normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize(),
    world = new THREE.Vector3(0, 1, 0),
    up = world.addScaledVector(normal, -world.dot(normal)).normalize(),
    right = up.clone().cross(normal),
    span = (axis) => {
      const along = points.map((p) => p.dot(axis))
      return [Math.min(...along), Math.max(...along)]
    },
    [r0, r1] = span(right),
    [u0, u1] = span(up)
  return {
    normal,
    up,
    right,
    w: r1 - r0,
    h: u1 - u0,
    centre: normal
      .clone()
      .multiplyScalar(a.dot(normal))
      .addScaledVector(right, (r0 + r1) / 2)
      .addScaledVector(up, (u0 + u1) / 2),
  }
}
