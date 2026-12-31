// The diary on the white desk is a real book: the clasp, the cover with the spine, sheets that bend.
// What is written in it comes as pictures of its pages. While somebody writes, the living page of
// the site lies on the paper, so here the paper is blank; when the book moves, the words are its own.
import * as THREE from 'three'
import { at, litLike } from './baked.js'

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  soft = (a, b, x) => {
    x = clamp((x - a) / (b - a))
    return x * x * (3 - 2 * x)
  },
  STRIPS = 32,
  ROWS = 8,
  LEAVES = 6,
  LENGTH = 2.1, // seconds to open the book
  TURN = 0.78, // seconds for one sheet
  STACK = 0.00022, // sheets lie one on another, not in one place
  UP = Math.PI / 2,
  // the edge of the pages is a little uneven, as it was modelled
  wave = (u) => 0.0005 * Math.sin(u * 14 + 5),
  HOLLOW = 0.0028, // how deep the front edge of the shut book is
  LEAN = 0.0026, // lower pages of an open book stick out of it
  OVER = 0.0003, // the upper page covers the edge of the stack
  // the window is in front and to the left of the desk: a sheet that stands up gets less light
  SKY = new THREE.Vector3(-0.42, 0.82, -0.38)

/** Warm paper with faint fibres. The same for all the sheets. */
function grain() {
  const canvas = document.createElement('canvas'),
    pen = canvas.getContext('2d'),
    [w, h] = [512, 696]
  canvas.width = w
  canvas.height = h
  pen.fillStyle = '#f6efdf'
  pen.fillRect(0, 0, w, h)
  // the golden ratio spreads the specks evenly and always in the same way
  const spread = (i, k) => (i * k) % 1
  for (let i = 0; i < 9000; i++) {
    pen.fillStyle = i % 2 ? 'rgb(118 92 54 / 4%)' : 'rgb(255 255 255 / 9%)'
    pen.fillRect(spread(i, 0.7548776662) * w, spread(i, 0.5698402909) * h, 1 + (i % 3), 1 + (i % 2))
  }
  pen.lineWidth = 0.7
  for (let i = 0; i < 420; i++) {
    const [x, y, a] = [
      spread(i, 0.8191725134) * w,
      spread(i, 0.6710436067) * h,
      spread(i, 0.5497004779) * 6.28,
    ]
    pen.strokeStyle = i % 3 ? 'rgb(110 84 48 / 6%)' : 'rgb(255 255 255 / 16%)'
    pen.beginPath()
    pen.arc(x, y, 5 + (i % 11), a, a + 0.7 + (i % 5) * 0.16)
    pen.stroke()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return map
}

/** A soft dark spot under the half of the book that was not there when the room was lit. */
function shadow(w, h, wide) {
  const canvas = document.createElement('canvas'),
    pen = canvas.getContext('2d'),
    k = 128 / (h + wide * 2)
  canvas.width = Math.round((w + wide * 2) * k)
  canvas.height = 128
  // the rectangle itself is outside the canvas, only its blurred shadow falls on it
  pen.shadowColor = '#000'
  pen.shadowBlur = wide * k * 0.85
  pen.shadowOffsetX = 1000
  pen.fillRect(wide * k - 1000, wide * k, w * k, h * k)
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w + wide * 2, h + wide * 2).rotateX(-UP),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  mesh.renderOrder = -1
  return mesh
}

/** From now on the points of a mesh may be moved: they are numbers in the space of its parent. */
function loosen(mesh) {
  const { geometry } = mesh,
    { count } = geometry.attributes.position,
    point = new THREE.Vector3(),
    turn = new THREE.Matrix3()
  mesh.updateMatrix()
  turn.getNormalMatrix(mesh.matrix)
  const [rest, sides] = ['position', 'normal'].map((name) => {
    const own = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      point.fromBufferAttribute(geometry.attributes[name], i)
      if (name === 'position') point.applyMatrix4(mesh.matrix)
      else point.applyMatrix3(turn).normalize()
      point.toArray(own, i * 3)
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(own.slice(), 3))
    return own
  })
  mesh.position.set(0, 0, 0)
  mesh.quaternion.identity()
  mesh.scale.set(1, 1, 1)
  mesh.updateMatrix()
  mesh.frustumCulled = false
  const { position, normal } = geometry.attributes
  return { count, rest, sides, position, normal }
}

/** A strap of thick leather: buttoned over the cover, then it bends away from the book. */
class Strap {
  constructor(meshes, w, T) {
    // its middle line from the back cover to the button, as it was modelled
    const line = new THREE.CatmullRomCurve3(
        [
          [0.0085, 0.001],
          [0.0122, T * 0.35],
          [0.0118, T * 0.72],
          [0.008, T + 0.0002],
          [-0.006, T + 0.0016],
          [-0.026, T + 0.001],
        ].map(([x, y]) => new THREE.Vector3(w / 2 + x, y, 0)),
      ).getSpacedPoints(48),
      last = line.length - 2
    this.start = line[0]
    this.steps = line.slice(0, -1).map((a, i) => {
      const b = line[i + 1]
      return { a, far: a.distanceTo(b), angle: Math.atan2(b.y - a.y, b.x - a.x), u: i / last }
    })
    // the end of the strap points to the left, half a turn away: the angle goes on without a jump
    for (const step of this.steps) if (step.angle < -UP) step.angle += Math.PI * 2
    this.parts = meshes.map((mesh) => {
      const part = loosen(mesh),
        { rest, count } = part
      part.near = Array.from({ length: count }, (_, i) => {
        const [x, y] = [rest[i * 3], rest[i * 3 + 1]]
        let best = 0
        const far = ({ a }) => Math.hypot(a.x - x, a.y - y)
        for (let j = 1; j <= last; j++) if (far(this.steps[j]) < far(this.steps[best])) best = j
        const { a, angle } = this.steps[best],
          [cos, sin, dx, dy] = [Math.cos(angle), Math.sin(angle), x - a.x, y - a.y]
        return [best, dx * cos + dy * sin, dy * cos - dx * sin]
      })
      return part
    })
  }

  /** `e` is 0 when it is buttoned and 1 when it hangs beside the book. */
  bend(e) {
    if (this.e === e) return
    this.e = e
    let [x, y] = [this.start.x, this.start.y]
    const now = this.steps.map(({ far, angle, u }) => {
      // the button opens first, the rest follows
      const own = soft(0, 1, clamp(e * 1.6 - 0.6 * (1 - u))),
        a = angle + (0.95 - 1.15 * u - angle) * own,
        one = { x, y, a, by: a - angle }
      x += Math.cos(a) * far
      y += Math.sin(a) * far
      return one
    })
    for (const { count, near, sides, position, normal } of this.parts) {
      for (let i = 0; i < count; i++) {
        const [j, along, out] = near[i],
          { x, y, a, by } = now[j],
          [cos, sin, c, s] = [Math.cos(a), Math.sin(a), Math.cos(by), Math.sin(by)],
          [nx, ny] = [sides[i * 3], sides[i * 3 + 1]]
        position.setXY(i, x + along * cos - out * sin, y + along * sin + out * cos)
        normal.setXY(i, nx * c - ny * s, nx * s + ny * c)
      }
      position.needsUpdate = normal.needsUpdate = true
    }
  }
}

const WHITE = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
WHITE.needsUpdate = true

/**
 * The words of a sheet: `inkA` on its upper side, `inkB` on the lower one, and how well each is seen.
 * The ink darkens the paper when its colour on the screen is already known, exactly as the living
 * page does that lies over it (mix-blend-mode: multiply).
 */
function inked(material) {
  const ink = {
      inkA: { value: WHITE },
      inkB: { value: WHITE },
      inked: { value: new THREE.Vector2() },
    },
    light = material.onBeforeCompile
  material.userData.ink = ink
  material.onBeforeCompile = (shader, renderer) => {
    light(shader, renderer)
    Object.assign(shader.uniforms, ink)
    shader.vertexShader =
      'attribute vec2 tone;varying vec2 vTone;varying vec2 vPage;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nvTone=tone;vPage=uv;',
      )
    shader.fragmentShader =
      'uniform sampler2D inkA;uniform sampler2D inkB;uniform vec2 inked;varying vec2 vTone;varying vec2 vPage;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          // in the evening the paper is a little lighter than it would be: he reads and writes on it
          '#include <map_fragment>\ndiffuseColor.rgb*=(gl_FrontFacing?vTone.x:vTone.y)*(1.+.42*mixw.y+.1*mixw.z);',
        )
        .replace(
          '#include <colorspace_fragment>',
          `#include <colorspace_fragment>
        if(gl_FrontFacing) gl_FragColor.rgb*=mix(vec3(1.),texture2D(inkA,vPage).rgb,inked.x);
        else gl_FragColor.rgb*=mix(vec3(1.),texture2D(inkB,vec2(1.-vPage.x,vPage.y)).rgb,inked.y);`,
        )
  }
  material.customProgramCacheKey = () => 'room-page'
}
const write = ({ material }, side, map, share = 1) => {
  const { ink } = material.userData
  ink[side ? 'inkB' : 'inkA'].value = map ?? WHITE
  ink.inked.value.setComponent(side, map ? share : 0)
}

/** How dark it is under a sheet that hangs over the page at the angle `a`, `s` of the way from the fold. */
function under(s, a) {
  if (!(a < UP)) return 1
  const edge = 0.04 + 0.34 * Math.sin(a)
  return 1 - 0.5 * Math.cos(a) ** 0.6 * (1 - soft(-edge, edge, s - Math.cos(a)))
}

export class Diary {
  /** `look`: `{ at, turn, size: [w, h], thick }` in Blender's axes. */
  constructor({ scene, groups, look, uniforms }) {
    const [w, h] = look.size,
      T = look.thick
    Object.assign(this, { w, h, T, k: 0 })
    /** The size of a page. */
    this.page = { w: w - 0.001, h: h - 0.002 }
    this.base = new THREE.Group()
    this.base.position.copy(at(...look.at))
    this.base.rotation.y = (look.turn * Math.PI) / 180
    scene.add(this.base)
    this.base.updateMatrixWorld()
    const pivot = (parent, x, y) => {
      const one = new THREE.Group()
      one.position.set(x, y, 0)
      parent.add(one)
      one.updateMatrixWorld()
      return one
    }
    const take = (parent, name) => {
      for (const mesh of groups[name] ?? []) parent.attach(mesh)
    }
    this.left = -w / 2 + 0.0015
    this.spine = pivot(this.base, this.left, 0.001)
    this.cover = pivot(this.spine, 0, T - 0.003)
    this.clasp = pivot(this.base, 0, 0)
    this.right = pivot(this.base, 0, 0.003)
    take(this.spine, 'vc_diaS')
    take(this.cover, 'vc_diaF')
    take(this.clasp, 'vc_diaZ')
    take(this.right, 'vc_diaP')
    this.strap = new Strap(this.clasp.children, w, T)
    this.stack = this.right.children.map(loosen)
    // the other half of the pages is the same block, seen in a mirror
    this.other = new THREE.Group()
    this.other.position.set(2 * this.left, 0.003, 0)
    this.other.scale.x = -1
    for (const mesh of this.right.children) this.other.add(mesh.clone())
    this.base.add(this.other)
    // the ribbon marks a page in the right half
    for (const mesh of groups.vc_diaB ?? [])
      if (mesh.material.name === 'ribbon') this.right.attach(mesh)

    const near = groups.vc_diaF[0],
      map = grain(),
      make = (geometry, color) => {
        const material = new THREE.MeshStandardMaterial({
          map,
          color: new THREE.Color(...color),
          roughness: 0.92,
          side: THREE.DoubleSide,
        })
        const { count } = geometry.attributes.position
        geometry.setAttribute(
          'tone',
          new THREE.BufferAttribute(new Float32Array(count * 2).fill(1), 2),
        )
        litLike(material, geometry, near, uniforms)
        inked(material)
        const mesh = new THREE.Mesh(geometry, material)
        mesh.frustumCulled = false
        return mesh
      },
      sheet = (_, rows = 1) => {
        const mesh = make(new THREE.PlaneGeometry(1, 1, STRIPS, rows), [2.75, 2.64, 2.4])
        this.base.add(mesh)
        return mesh
      }
    /** The pages that lie open: the right one and the left one. */
    this.sheets = [sheet(0, ROWS), sheet(1, ROWS)]
    this.leaves = Array.from({ length: LEAVES }, (_, i) => sheet(i))
    // the inner side of the cover was never lit while the book lay shut
    this.cover.add(
      make(
        new THREE.PlaneGeometry(w - 0.006, h - 0.006).rotateX(UP).translate(w / 2, -0.0016, 0),
        [1.5, 1.32, 1.06],
      ),
    )
    this.spot = shadow(w, h, 0.03)
    this.spot.position.y = 0.0007
    this.base.add(this.spot)

    this.maps = new WeakMap() // canvas -> its texture
    this.now = { left: null, right: null }
    this.lines = null // an empty page with its lines
    this.share = 1 // how well the words of the open pages are seen
    this.fading = null
    this.flight = null
    this.pose()
  }

  // ---- what is written

  /** The picture of a canvas for the video card. It is read anew: the canvas may have changed. */
  read(canvas) {
    if (!canvas) return null
    const size = `${canvas.width}x${canvas.height}`
    let map = this.maps.get(canvas)
    if (!map) {
      map = new THREE.CanvasTexture(canvas)
      map.anisotropy = 8
      this.maps.set(canvas, map)
    } else if (map.userData.size !== size) map.dispose()
    map.userData.size = size
    map.needsUpdate = true
    return map
  }

  /** The words of the open pages: canvases, or null for blank paper. `lines` is an empty page. */
  write({ left, right, lines }) {
    this.now = { left: this.read(left), right: this.read(right) }
    if (lines) this.lines = this.read(lines)
    this.share = 1
    this.fading = null
    this.pose()
  }

  /** The words fade (0) when the living page has come to the same place, or appear (1). */
  fade(to, ms = 0) {
    if (ms > 0 && this.share !== to) this.fading = { to, pace: 1000 / ms }
    else {
      this.share = to
      this.fading = null
      this.dress()
    }
  }

  dress() {
    const [right, left] = this.sheets
    write(right, 0, this.now.right, this.share)
    write(left, 1, this.now.left, this.share)
  }

  // ---- how it moves

  /**
   * A sheet from the fold: its angle there, its bend, how high it lies and how the fold pulls it
   * down. `over` is the angle of the nearest sheet that hangs over it. One that lies on the stack
   * has the same uneven edge as the stack.
   */
  curl({ geometry }, { angle, bend = 0, y, dip = 0, over = UP }) {
    const { position, normal, uv, tone } = geometry.attributes,
      rows = geometry.parameters.heightSegments,
      { w, h } = this.page,
      step = w / STRIPS,
      flat = SKY.y
    let [x, up] = [0, 0]
    for (let i = 0; i <= STRIPS; i++) {
      const s = i / STRIPS,
        a = angle + bend * (s - 0.35),
        [sin, cos] = [Math.sin(a), Math.cos(a)],
        low = dip * Math.exp(-s * 15),
        // the sides of a sheet look at different parts of the room
        day = SKY.y * cos - SKY.x * sin - flat,
        night = -SKY.y * cos + SKY.x * sin - flat,
        fold = (1 - 0.34 * Math.exp(-s * 26)) * under(s, over)
      for (let row = 0; row <= rows; row++) {
        const n = row * (STRIPS + 1) + i
        let z = (row / rows - 0.5) * h,
          out = 0
        if (rows > 1) {
          if (row === 0) z -= wave(1 - s) + OVER
          if (row === rows) z += wave(s) + OVER
          if (i === STRIPS) out = wave(1 - row / rows) + OVER
        }
        position.setXYZ(n, this.fold + x + out * cos, y + up - low, z)
        normal.setXYZ(n, -sin, cos, 0)
        uv.setXY(n, s + out / w, 0.5 - z / h)
        tone.setXY(
          n,
          clamp(1 + day * 0.5, 0.56, 1.1) * fold,
          clamp(1 + night * 0.5, 0.56, 1.1) * fold,
        )
      }
      x += Math.cos(a) * step
      up += Math.sin(a) * step
    }
    position.needsUpdate = normal.needsUpdate = uv.needsUpdate = tone.needsUpdate = true
  }

  /** The sides of both stacks: they go down to the fold with the pages and lean out of the book. */
  shape(half, dip) {
    if (this.shaped === half) return
    this.shaped = half
    const high = this.T - 0.0062,
      open = half * 2
    for (const { count, rest, sides, position } of this.stack) {
      for (let i = 0; i < count; i++) {
        const [x, y] = [rest[i * 3], rest[i * 3 + 1]],
          s = clamp((x - this.left) / this.page.w),
          v = clamp(y / high),
          front = sides[i * 3] > 0.6 ? HOLLOW * Math.sin(v * Math.PI) : 0
        position.setXY(
          i,
          x + open * (LEAN * (1 - v) * s + front),
          y - (dip * Math.exp(-s * 15) * v) / (1 - half),
        )
      }
      position.needsUpdate = true
    }
  }

  /** A sheet on its way from the right (p = 0) to the left (1), the `i`-th of `n` from the top. */
  fly(leaf, p, i, n, [r, l]) {
    // it lags behind the hand: bends back on the way up and forward on the way down
    const lag = Math.sin(p * Math.PI) * (0.95 - i * 0.07) * (1 - 0.4 * soft(0.3, 0.7, p)),
      y = (r + (n - i) * STACK) * (1 - p) + (l + (i + 1) * STACK) * p
    leaf.visible = true
    this.curl(leaf, { angle: Math.PI * p, bend: -lag, y, dip: this.dip * Math.abs(2 * p - 1) })
  }

  pose() {
    const { k, T } = this,
      cover = soft(0.1, 0.6, k),
      fall = soft(0.34, 0.66, k),
      // sheets begin to lie down on the left when the cover is already there
      half = soft(0.54, 0.98, k) * 0.5,
      dip = (this.dip = 0.004 * half * 2),
      inside = T - 0.0062
    // the spine lies down under the middle of the pages: both halves of the cover look out evenly
    this.fold = this.left - fall * T * 0.42
    this.right.position.x = this.fold - this.left - 0.0005 * fall
    this.other.position.x = this.fold + this.left + 0.0005 * fall
    this.strap.bend(clamp(k / 0.24))
    this.shape(half, dip)
    this.spine.rotation.z = (fall * Math.PI) / 2
    this.cover.rotation.z = Math.PI * cover - (fall * Math.PI) / 2
    this.right.scale.y = 1 - half
    this.other.scale.y = Math.max(0.001, half)
    this.other.visible = half > 0.01
    this.spot.position.x = this.fold - this.w / 2 - 0.004
    this.spot.material.opacity = 0.34 * soft(0.5, 1, cover)
    this.spot.visible = cover > 0.5

    const heights = [0.003 + inside * (1 - half), 0.003 + inside * half],
      { flight } = this
    // where every sheet in the air is: from 0 on the right to 1 on the left
    let ways = []
    if (flight) ways = flight.ways()
    else if (k > 0.02 && k < 1)
      ways = this.leaves.map((_, i) => soft(0.36 + i * 0.055, 0.68 + i * 0.062, k))
    const n = ways.length
    this.leaves.forEach((leaf, i) => {
      if (i < n) this.fly(leaf, ways[i], i, n, heights)
      else leaf.visible = false
    })
    // the last of them hangs over the right page, the first one over the left page
    const [right, left] = this.sheets
    this.curl(right, { angle: 0, y: heights[0], dip, over: n ? ways[n - 1] * Math.PI : UP })
    this.curl(left, { angle: Math.PI, y: heights[1], dip, over: n ? (1 - ways[0]) * Math.PI : UP })
    right.visible = k > 0.02
    left.visible = half > 0.02
    if (flight) return
    this.dress()
    // the book opens where it was left: the last sheet has the left page on its back
    this.leaves.forEach((leaf, i) => {
      write(leaf, 0, this.lines)
      write(leaf, 1, i === LEAVES - 1 ? this.now.left : null)
    })
    if (n && ways[n - 1] < 1) write(left, 1, null)
  }

  /** One step to the open (1) or the shut (0) book; true when it is there. */
  show(to, dt) {
    if (this.flight) this.land(this.flight.p > 0.5)
    if (this.k === to) return true
    const way = (to ? 1 : -1.35) * (dt / LENGTH)
    this.k = clamp(this.k + way)
    this.pose()
    return this.k === to
  }

  /**
   * Sheets go over: `dir` 1 to the next days, -1 back, `count` of them. `next` are canvases of the
   * pages that will lie open. `held`: a finger holds the sheet, see pull() and drop(). The promise
   * tells whether the new pages have come.
   */
  turn({ dir, count = 1, next, held = false, ms = (TURN + 0.1 * (count - 1)) * 1000 }) {
    if (this.flight) this.land(this.flight.p > 0.5)
    const old = this.now,
      to = { left: this.read(next.left), right: this.read(next.right) },
      gap = count > 1 ? 0.42 / (count - 1) : 0,
      n = Math.min(count, LEAVES)
    const flight = (this.flight = {
      p: 0,
      aim: 0,
      goal: held ? null : 1,
      pace: 1000 / ms,
      from: 0,
      t: 0,
      to,
      // the sheet that lies above goes first
      ways: () =>
        Array.from({ length: n }, (_, i) => {
          const turn = dir > 0 ? i : n - 1 - i,
            q = clamp((flight.p - turn * gap) / (1 - gap * (n - 1)))
          return dir > 0 ? q : 1 - q
        }),
    })
    this.share = 1
    this.fading = null
    const [right, left] = this.sheets
    write(right, 0, dir > 0 ? to.right : old.right)
    write(left, 1, dir > 0 ? old.left : to.left)
    for (let i = 0; i < n; i++) {
      const [first, last] = dir > 0 ? [i === 0, i === n - 1] : [i === n - 1, i === 0]
      const [face, back] =
        dir > 0 ? [first && old.right, last && to.left] : [last && to.right, first && old.left]
      write(this.leaves[i], 0, face || this.lines)
      write(this.leaves[i], 1, back || null)
    }
    this.pose()
    return new Promise((done) => (flight.done = done))
  }

  /** The finger has pulled the sheet to `p` of its way. */
  pull(p) {
    if (this.flight?.goal === null) this.flight.aim = clamp(p)
  }
  /** The finger has let it go: it falls to the other side or back. */
  drop(over) {
    const { flight } = this
    if (!flight || flight.goal !== null) return
    flight.from = flight.p
    flight.goal = over ? 1 : 0
    flight.pace = 1 / (0.16 + 0.5 * Math.abs(flight.goal - flight.p))
  }
  land(over) {
    const { flight } = this
    if (!flight) return
    this.flight = null
    if (over) this.now = flight.to
    this.pose()
    flight.done(over)
  }

  /** Something of the book moves by itself: it has to be drawn in every frame. */
  get busy() {
    return !!this.flight || !!this.fading
  }

  update(dt) {
    const { flight, fading } = this
    if (fading) {
      const step = dt * fading.pace
      this.share += clamp(fading.to - this.share, -step, step)
      if (this.share === fading.to) this.fading = null
      this.dress()
    }
    if (!flight) return
    if (flight.goal === null) {
      flight.p += (flight.aim - flight.p) * (1 - Math.exp(-dt * 24))
      return this.pose()
    }
    flight.t = Math.min(1, flight.t + dt * flight.pace)
    const e = flight.from ? 1 - (1 - flight.t) ** 2 : soft(0, 1, flight.t)
    flight.p = flight.from + (flight.goal - flight.from) * e
    if (flight.t < 1) this.pose()
    else this.land(flight.goal === 1)
  }

  // ---- where it is

  /** The open spread and the shut book as the camera must see them. */
  get frame() {
    const { base } = this
    base.updateMatrixWorld()
    const axis = (i) => new THREE.Vector3().setFromMatrixColumn(base.matrixWorld, i).normalize(),
      point = (x, y) => new THREE.Vector3(x, y, 0).applyMatrix4(base.matrixWorld)
    return {
      fold: point(this.left - this.T * 0.42, this.T * 0.5),
      shut: point(0, this.T),
      right: axis(0),
      up: axis(2).negate(),
      normal: axis(1),
      page: this.page,
    }
  }

  /** The corners of both open pages in the pixels of the window, each from its left top one. */
  corners(camera) {
    const { fold } = this,
      { w, h } = this.page,
      y = this.T * 0.5,
      dot = (x, z) => {
        const p = new THREE.Vector3(x, y, z).applyMatrix4(this.base.matrixWorld).project(camera)
        return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight]
      },
      sheet = (a, b) => [dot(a, -h / 2), dot(b, -h / 2), dot(b, h / 2), dot(a, h / 2)]
    return { left: sheet(fold - w, fold), right: sheet(fold, fold + w) }
  }
}
