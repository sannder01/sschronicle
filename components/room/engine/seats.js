// Two places to sit: the chair at the computer and the stool at the white desk. The hero walks up,
// turns round, sits down (his feet stay where they stood), and only then the camera goes to the
// screen or to the diary. Standing up is the same film backwards.
// The computer chair turns only as far as its back does not touch the desk (`sides`), and the hero
// stands a little farther from the desk (`aside`), so that his arm does not go into it either.
import * as THREE from 'three'
import { at } from './baked.js'

const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  soft = (x) => {
    x = cl(x)
    return x * x * (3 - 2 * x)
  },
  wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)),
  mixTurn = (a, b, k) => a + wrap(b - a) * k,
  // the direction a figure looks at, from an angle on the plan (0 is along x, counter-clockwise)
  yawOf = (deg) => Math.atan2(Math.cos((deg * Math.PI) / 180), -Math.sin((deg * Math.PI) / 180))

export class Seats {
  /** `chair` is the turning part of the computer chair; `seats` tells where everything is. */
  constructor({ player, seats, scene, chair }) {
    this.player = player
    this.seats = seats
    this.look = new THREE.Vector3()
    this.at = null // the seat in use
    this.k = 0 // 0 stands, 1 sits
    this.phase = 'free' // free, walk, turn, down, swing, sat, swing-back, up
    this.time = 0
    if (chair && seats.pc) {
      const { axis, now } = seats.pc
      this.chair = new THREE.Group()
      this.chair.position.copy(at(axis[0], axis[1], 0))
      scene.add(this.chair)
      this.chair.updateMatrixWorld()
      for (const mesh of chair) this.chair.attach(mesh)
      this.rest = (now * Math.PI) / 180
      this.angle = this.rest
    }
  }

  has(key) {
    return key in this.seats
  }

  /** The seat the hero can take from where he stands: `{ key, far }`. */
  near() {
    if (this.phase !== 'free') return null
    let best = null
    for (const [key, { axis }] of Object.entries(this.seats)) {
      const far = Math.hypot(this.player.p.x - axis[0], -this.player.p.z - axis[1])
      if (far < (best?.far ?? 0.86)) best = { key, far }
    }
    return best
  }

  sit(key) {
    if (this.phase !== 'free') return false
    const seat = this.seats[key],
      { p } = this.player
    // the side of the seat which is closer to him
    const side = seat.sides
      .map((deg) => {
        const a = (deg * Math.PI) / 180,
          aside = seat.aside ?? 0,
          desk = (seat.facing * Math.PI) / 180,
          x = seat.axis[0] + Math.cos(a) * seat.feet - Math.cos(desk) * aside,
          y = seat.axis[1] + Math.sin(a) * seat.feet - Math.sin(desk) * aside
        return {
          deg,
          x,
          y,
          far: Math.hypot(p.x - x, -p.z - y),
          // where his feet are when he already sits: forward and to his left
          feet: seat.feet - Math.cos(desk - a) * aside,
          across: -Math.sin(desk - a) * aside,
        }
      })
      .sort((a, b) => a.far - b.far)[0]
    this.at = key
    this.side = side
    this.player.busy = true
    this.hands = seat.hands.map((hand) => at(...hand))
    this.look.copy(at(...seat.look))
    this.player.hero.sit = {
      k: 0,
      y: seat.hip,
      z: seat.back,
      feet: side.feet,
      across: side.across,
      toe: seat.toe,
      lean: seat.lean,
      hands: this.hands,
      reach: 0,
      typing: false,
    }
    this.go('walk')
    return true
  }

  stand() {
    if (this.phase === 'sat') this.go('swing-back')
    else if (this.phase !== 'free') this.leave = true
  }

  go(phase) {
    this.phase = phase
    this.time = 0
  }

  turnChair(angle, down) {
    if (!this.chair || this.at !== 'pc') return
    this.angle = angle
    this.chair.rotation.y = angle - this.rest
    this.chair.position.y = -down * (this.seats.pc.sink ?? 0)
  }

  update(dt) {
    if (this.phase === 'free') return
    const seat = this.seats[this.at],
      { player, side } = this,
      { sit } = player.hero,
      outside = yawOf(side.deg), // he looks away from the seat
      inside = yawOf(seat.facing), // and then at the desk
      t = (this.time += dt)
    if (this.phase === 'walk') {
      if (player.walk(dt, side.x, -side.y) || t > 4) {
        player.p.set(side.x, 0, -side.y)
        this.go('turn')
        this.from = this.angle
      }
    } else if (this.phase === 'turn') {
      const done = player.turn(dt, outside)
      this.turnChair(mixTurn(this.from, (side.deg * Math.PI) / 180, soft(t / 0.75)), 0)
      if ((done && t > 0.75) || t > 1.6) this.go('down')
    } else if (this.phase === 'down' || this.phase === 'up') {
      const length = this.phase === 'down' ? 0.95 : 0.85,
        x = soft(t / length)
      this.k = this.phase === 'down' ? x : 1 - x
      this.place(seat, side, outside)
      this.turnChair((side.deg * Math.PI) / 180, this.k)
      if (t >= length) {
        if (this.phase === 'down') this.go('swing')
        else this.free()
      }
    } else if (this.phase === 'swing' || this.phase === 'swing-back') {
      const forth = this.phase === 'swing',
        length = 0.2 + Math.abs(wrap(inside - outside)) * 0.5,
        x = soft(t / length),
        k = forth ? x : 1 - x
      this.k = 1
      player.yaw = mixTurn(outside, inside, k)
      const angle = mixTurn((side.deg * Math.PI) / 180, (seat.facing * Math.PI) / 180, k)
      this.place(seat, null, player.yaw)
      this.turnChair(angle, 1)
      this.step(k)
      sit.reach = soft(k * 1.6 - 0.6)
      sit.typing = false
      if (t >= length) this.go(forth ? 'sat' : 'up')
    } else if (this.phase === 'sat') {
      sit.reach = Math.min(1, sit.reach + dt * 3)
      sit.typing = this.at === 'pc'
      if (this.leave) {
        this.leave = false
        this.go('swing-back')
      }
    }
    if (sit) sit.k = this.k
  }

  /** The feet: 0 is where he stood, 1 is straight in front of the seat. */
  step(k) {
    const { sit } = this.player.hero,
      { side } = this
    sit.feet = side.feet + (this.seats[this.at].feet - side.feet) * k
    sit.across = side.across * (1 - k)
  }

  /** The root slides from the place where he stood to the axis of the seat. */
  place(seat, side, yaw) {
    const { p } = this.player,
      [x, y] = seat.axis
    if (side) p.set(side.x + (x - side.x) * this.k, 0, -(side.y + (y - side.y) * this.k))
    else p.set(x, 0, -y)
    this.player.yaw = yaw
    this.player.v = this.player.sp = 0
  }

  free() {
    const { player } = this
    player.busy = false
    player.hero.sit = null
    this.k = 0
    this.at = null
    this.leave = false
    this.phase = 'free'
  }

  /** Puts him on the seat at once: the room is opened again after the computer. */
  jump(key) {
    this.sit(key)
    const seat = this.seats[key]
    this.k = 1
    this.place(seat, null, yawOf(seat.facing))
    this.turnChair((seat.facing * Math.PI) / 180, 1)
    this.step(1)
    Object.assign(this.player.hero.sit, { k: 1, reach: 1 })
    this.go('sat')
  }
}
