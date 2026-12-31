// Walking around like in a game: the hero, the camera behind his back, furniture he cannot pass
// through and the light of the room on him.
import * as THREE from 'three'
const V = THREE.Vector3,
  cl = (x, a, b) => Math.max(a, Math.min(b, x)),
  wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
export class Player {
  constructor(S, hero, nav, meta) {
    this.S = S
    this.hero = hero
    this.P = meta.probes
    this.room = meta.size
    const h = new Uint16Array(nav.slice(0, 10))
    this.nx = h[0]
    this.ny = h[1]
    this.vx = h[2]
    this.vy = h[3]
    this.vz = h[4]
    this.sd = new Uint8Array(nav, 10, this.nx * this.ny)
    this.vo = new Uint8Array(nav, 10 + this.nx * this.ny)
    this.p = new V(1.12, 0, -0.78)
    this.yaw = 0
    this.cy = 0
    this.cp = -0.12
    this.dist = 1.75
    this.cd = 1.75
    this.sp = 0
    this.first = false
    this.near = 1
    this.mix = [1, 0, 0] // day, evening, sunset
    this.busy = false // a scene moves him: sits down, stands up
    this.joy = [0, 0]
    this.key = {}
    this.run = false
    S.add(hero.root)
    const n = 64,
      a = new Uint8Array(n * n * 4)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const r = Math.hypot(x - 31.5, y - 31.5) / 31.5,
          t = cl(1 - r, 0, 1)
        a[(y * n + x) * 4 + 3] = 255 * t * t * (3 - 2 * t)
      }
    const t = new THREE.DataTexture(a, n, n)
    t.magFilter = t.minFilter = THREE.LinearFilter
    t.needsUpdate = true
    this.sh = [
      [0.62, 0.62, 0.42],
      [0.2, 0.36, 0.5],
      [0.2, 0.36, 0.5],
    ].map(([w, d, o], i) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          map: t,
          color: 0,
          transparent: true,
          opacity: o,
          depthWrite: false,
          toneMapped: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        }),
      )
      m.renderOrder = 2 + i
      m.frustumCulled = false
      S.add(m)
      return m
    })
    this.eye = new V()
    this.q = new THREE.Quaternion()
    this.c = new THREE.Color(1, 1, 1)
    this.s = new THREE.Color(1, 1, 1)
    this.d = new V(-0.35, 0.62, 0.72).normalize()
    this.place(...meta.start)
  }
  place(x, y, yaw) {
    this.p.set(x, 0, -y)
    this.yaw = this.hero.root.rotation.y = yaw
    this.cy = yaw + Math.PI
    this.hero.root.position.copy(this.p)
  }
  sdf(x, z) {
    const u = cl((x + 0.1) / 0.02 - 0.5, 0, this.nx - 1.001),
      v = cl((-z + 2) / 0.02 - 0.5, 0, this.ny - 1.001),
      i = u | 0,
      j = v | 0,
      a = u - i,
      b = v - j,
      g = (i, j) => this.sd[i * this.ny + j]
    return (
      ((g(i, j) * (1 - b) + g(i, j + 1) * b) * (1 - a) +
        (g(i + 1, j) * (1 - b) + g(i + 1, j + 1) * b) * a -
        64) /
      100
    )
  }
  push(R) {
    for (let k = 0; k < 4; k++) {
      const p = this.p,
        d = this.sdf(p.x, p.z)
      if (d >= R) return
      const e = 0.02,
        gx = this.sdf(p.x + e, p.z) - this.sdf(p.x - e, p.z),
        gz = this.sdf(p.x, p.z + e) - this.sdf(p.x, p.z - e),
        l = Math.hypot(gx, gz) || 1
      p.x += (gx / l) * (R - d)
      p.z += (gz / l) * (R - d)
    }
  }
  solid(p) {
    const i = ((p.x + 0.1) / 0.04) | 0,
      j = ((-p.z + 2) / 0.04) | 0,
      k = (p.y / 0.04) | 0
    if (p.x < -0.1 || p.y < 0 || -p.z < -2 || i >= this.vx || j >= this.vy || k >= this.vz)
      return true
    const b = (i * this.vy + j) * this.vz + k
    return (this.vo[b >> 3] >> (7 - (b & 7))) & 1
  }
  look(dx, dy) {
    this.cy -= dx
    this.cp = cl(this.cp - dy, -1.15, 0.75)
  }
  zoom(d) {
    if (this.first && d > 0) {
      this.first = false
      this.dist = 0.9
    } else this.dist = cl(this.dist + d, 0.3, 2.6)
    if (this.dist < 0.5) {
      this.first = true
    }
  }
  update(dt, active) {
    if (this.busy) return this.pose(dt)
    const K = this.key,
      on = (...c) => (c.some((k) => K[k]) ? 1 : 0)
    let f = active ? on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - this.joy[1] : 0,
      s = active ? on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + this.joy[0] : 0,
      m = Math.hypot(f, s)
    if (m < 0.08) m = 0
    const mag = Math.min(1, m),
      run = on('ShiftLeft', 'ShiftRight') || this.run
    let want = 0
    if (m) {
      const fx = -Math.sin(this.cy),
        fz = -Math.cos(this.cy),
        dx = (fx * f - fz * s) / m,
        dz = (fz * f + fx * s) / m,
        t = Math.atan2(dx, dz),
        df = wrap(t - this.yaw)
      this.yaw = wrap(this.yaw + cl(df, -1, 1) * (1 - Math.exp(-dt * 11)))
      want = (run ? 2.05 : 1.12) * mag * Math.max(0, Math.cos(df))
    } else if (this.first && active) {
      const df = wrap(this.cy + Math.PI - this.yaw)
      if (Math.abs(df) > 0.5)
        this.yaw = wrap(this.yaw + (df - Math.sign(df) * 0.5) * (1 - Math.exp(-dt * 7)))
    }
    if (m) this.face = 0
    else if (this.face) {
      const df = wrap(this.cy + Math.PI - this.yaw)
      this.yaw = wrap(this.yaw + df * (1 - Math.exp(-dt * 3.2)))
      if (Math.abs(df) < 0.02) this.face = 0
    }
    this.sp += (want - this.sp) * (1 - Math.exp(-dt * (want > this.sp ? 7 : 11)))
    if (this.sp < 0.02 && !want) this.sp = 0
    const ox = this.p.x,
      oz = this.p.z
    this.p.x += Math.sin(this.yaw) * this.sp * dt
    this.p.z += Math.cos(this.yaw) * this.sp * dt
    this.push(0.155)
    const real = dt ? Math.hypot(this.p.x - ox, this.p.z - oz) / dt : 0
    this.v = (this.v || 0) + (Math.min(real, this.sp) - (this.v || 0)) * (1 - Math.exp(-dt * 14))
    if (this.v < 0.03 && !want) this.v = 0
    this.pose(dt)
  }
  /** A step by itself to the point on the floor; true when he is there. */
  walk(dt, x, z, speed = 1.12) {
    const dx = x - this.p.x,
      dz = z - this.p.z,
      left = Math.hypot(dx, dz)
    if (left < 0.012) {
      this.v = this.sp = 0
      return true
    }
    const step = Math.min(left, speed * Math.min(1, left * 4 + 0.15) * dt)
    this.yaw = wrap(this.yaw + wrap(Math.atan2(dx, dz) - this.yaw) * (1 - Math.exp(-dt * 10)))
    this.p.x += (dx / left) * step
    this.p.z += (dz / left) * step
    this.v = dt ? step / dt : 0
    return false
  }
  /** Turns on the spot; true when he looks there. */
  turn(dt, yaw) {
    const left = wrap(yaw - this.yaw)
    this.v = this.sp = 0
    this.yaw = wrap(this.yaw + left * (1 - Math.exp(-dt * 9)))
    return Math.abs(left) < 0.02
  }
  pose(dt) {
    const g = this.hero,
      r = g.root
    r.position.copy(this.p)
    r.rotation.y = this.yaw
    this.light(dt)
    g.look = this.gaze
    g.update(dt, this.v)
    r.updateMatrixWorld(true)
    const y = 0.004
    this.sh[0].position.set(this.p.x, y, this.p.z)
    for (const [i, n] of [
      [1, 'FootL'],
      [2, 'FootR'],
    ]) {
      const b = g.B[n].getWorldPosition(new V()),
        o = this.sh[i]
      o.position.set(b.x + Math.sin(this.yaw) * 0.055, y, b.z + Math.cos(this.yaw) * 0.055)
      o.rotation.y = this.yaw
      o.material.opacity = 0.55 * Math.exp(-Math.max(0, b.y - 0.09) * 14)
    }
  }
  /** The camera of the game: writes `this.eye` and `this.q`. */
  camera(dt) {
    const W = this.room.w,
      L = this.room.l
    const E = new THREE.Euler(this.cp, this.cy, 0, 'YXZ')
    this.q.setFromEuler(E)
    const back = new V(0, 0, 1).applyQuaternion(this.q),
      right = new V(Math.cos(this.cy), 0, -Math.sin(this.cy)),
      head = this.hero.B.Head.getWorldPosition(new V())
    this.near += ((this.first ? 0 : 1) - this.near) * (1 - Math.exp(-dt * 10))
    const side = (innerWidth < innerHeight ? 0.09 : 0.22) * cl(this.dist / 1.5, 0.3, 1),
      pv = new V(this.p.x, 1.4 + (this.cp < 0 ? 0 : -this.cp * 0.12), this.p.z)
    let t = 0
    const a = pv.clone()
    for (; t < side; t += 0.02) {
      a.copy(pv).addScaledVector(right, t + 0.06)
      if (this.solid(a) || a.x > W - 0.08 || a.x < 0.08) break
    }
    pv.addScaledVector(right, Math.max(0, t - 0.02))
    let d = 0
    for (; d < this.dist; d += 0.02) {
      a.copy(pv).addScaledVector(back, d + 0.07)
      if (
        this.solid(a) ||
        a.x < 0.07 ||
        a.x > W - 0.07 ||
        a.y > 2.5 ||
        a.y < 0.12 ||
        -a.z > L - 0.06
      )
        break
    }
    d = Math.max(0.02, Math.min(d, this.dist))
    this.cd =
      d < this.cd
        ? Math.max(d, this.cd - dt * 9)
        : this.cd + (d - this.cd) * (1 - Math.exp(-dt * 4))
    if (this.cd > d + 0.12) this.cd = d + 0.12
    const e3 = pv.addScaledVector(back, this.cd),
      f = new V(Math.sin(this.yaw), 0, Math.cos(this.yaw)),
      e1 = new V(this.p.x, head.y + 0.13, this.p.z).addScaledVector(f, 0.02)
    this.eye.lerpVectors(e1, e3, this.near)
    const fw = back.clone().negate(),
      front = this.eye.clone().sub(head),
      af = Math.abs(wrap(Math.atan2(front.x, front.z) - this.yaw))
    this.gaze =
      !this.first && af < 1.35 && front.length() > 0.5
        ? this.eye.clone()
        : head.clone().addScaledVector(fw, 3)
    this.hide =
      this.near < 0.35 ||
      this.eye.distanceTo(new V(this.p.x, cl(this.eye.y, 0.2, 1.6), this.p.z)) < 0.3
  }
  light(dt) {
    if (!this.P) return
    const { x: X, y: Y, day, night, gold } = this.P,
      [kd, kn, kg] = this.mix,
      N = [X.length, Y.length],
      u = cl((this.p.x - X[0]) / (X[1] - X[0]), 0, N[0] - 1.001),
      v = cl((-this.p.z - Y[0]) / (Y[1] - Y[0]), 0, N[1] - 1.001),
      i = u | 0,
      j = v | 0,
      a = u - i,
      b = v - j,
      o = new Array(12).fill(0)
    for (const [p, q, w] of [
      [i, j, (1 - a) * (1 - b)],
      [i + 1, j, a * (1 - b)],
      [i, j + 1, (1 - a) * b],
      [i + 1, j + 1, a * b],
    ]) {
      const n = q * N[0] + p
      for (let c = 0; c < 12; c++)
        o[c] += w * (day[n][c] * kd + night[n][c] * kn + (gold?.[n][c] ?? 0) * kg)
    }
    // a probe holds the mean rgb, then its gradients along x, y and z
    const lum = (i) => 0.3 * o[i] + 0.6 * o[i + 1] + 0.1 * o[i + 2],
      g = new V(lum(3), lum(6), lum(9)),
      A = lum(0),
      dir = g.clone()
    if (dir.lengthSq() < 1e-9) dir.set(0, 1, 0)
    dir.normalize()
    const tc = new V(this.eye.x - this.p.x, 0, this.eye.z - this.p.z).normalize()
    dir.multiplyScalar(0.75).addScaledVector(tc, this.first ? 0 : 0.42)
    dir.y = Math.max(dir.y, 0) + 0.42
    dir.normalize()
    const lit = [],
      shd = []
    for (let c = 0; c < 3; c++) {
      const am = o[c],
        gr = o[3 + c] * dir.x + o[6 + c] * dir.y + o[9 + c] * dir.z
      lit.push(am + Math.max(0, gr))
      shd.push(Math.max(am - 0.7 * Math.max(0, gr), am * 0.3))
    }
    const tone = (q, ref) => {
      const l = Math.max(1e-6, 0.3 * q[0] + 0.6 * q[1] + 0.1 * q[2]),
        t = ref * Math.pow(l / (l + this.w0 * kd + this.w1 * kn + this.w2 * kg), 0.62),
        sat = 0.62
      return q.map((x) => t * (1 + (x / l - 1) * sat))
    }
    const C = tone(lit, 1.13),
      D = tone(shd, 1.13),
      e = this.lt ? 1 - Math.exp(-dt * 6) : 1
    this.lt = 1
    this.c.lerp(new THREE.Color(...C.map((x) => cl(x, 0, 1.03))), e)
    const r = new THREE.Color(...C.map((x, i) => cl((D[i] / Math.max(x, 1e-6)) * 1.16, 0.62, 1.1)))
    this.s.lerp(new THREE.Color(this.c.r * r.r, this.c.g * r.g, this.c.b * r.b), e)
    this.d.lerp(dir, e).normalize()
    this.hero.setLight(this.c, this.s, this.d)
  }
}
Player.prototype.w0 = 0.16
Player.prototype.w1 = 0.1
Player.prototype.w2 = 0.34
