// The diary on the white desk opens by itself: the clasp, the cover with the spine, a few pages.
// Then the page of the site with the real entries comes to the same place.
import * as THREE from 'three'
import { at, litLike } from './baked.js'

const clamp = (x) => Math.max(0, Math.min(1, x)),
  soft = (a, b, x) => {
    x = clamp((x - a) / (b - a))
    return x * x * (3 - 2 * x)
  },
  STRIPS = 18,
  LEAVES = 6,
  LENGTH = 2.1 // seconds

/** `src` is a picture of the paper of the real pages: they must come without a jump of colour. */
function ruledPaper(src) {
  const canvas = document.createElement('canvas'),
    pen = canvas.getContext('2d')
  canvas.width = 384
  canvas.height = 520
  pen.fillStyle = '#efe4cc'
  pen.fillRect(0, 0, 384, 520)
  for (let i = 0; i < 2600; i++) {
    pen.fillStyle = i % 2 ? 'rgb(120 92 50 / 3%)' : 'rgb(255 255 255 / 5%)'
    pen.fillRect((i * 97.13) % 384, (i * 61.71) % 520, 1 + (i % 3), 1)
  }
  const rule = () => {
    pen.fillStyle = 'rgb(96 76 50 / 26%)'
    for (let y = 62; y < 490; y += 19) pen.fillRect(18, y, 348, 1)
  }
  rule()
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  if (src) {
    const sheet = new Image()
    sheet.onload = () => {
      pen.drawImage(sheet, 9, 46, 418, 510, 0, 0, 384, 520)
      rule()
      map.needsUpdate = true
    }
    sheet.src = src
  }
  return map
}

export class Diary {
  /** `look`: `{ at, turn, size: [w, h], thick }` in Blender's axes. */
  constructor({ scene, groups, look, uniforms, paper }) {
    const [w, h] = look.size,
      T = look.thick
    Object.assign(this, { w, h, T, k: 0 })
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
    this.clasp = pivot(this.base, w / 2 + 0.001, T * 0.5)
    this.right = pivot(this.base, 0, 0.003)
    take(this.spine, 'vc_diaS')
    take(this.cover, 'vc_diaF')
    take(this.clasp, 'vc_diaZ')
    take(this.right, 'vc_diaP')
    // the other half of the pages is the same block, seen in a mirror
    this.other = new THREE.Group()
    this.other.position.set(2 * this.left, 0.003, 0)
    this.other.scale.x = -1
    for (const mesh of this.right.children) this.other.add(mesh.clone())
    this.base.add(this.other)

    this.back = groups.vc_diaB ?? [] // the lower cover and the ribbon never move

    const near = groups.vc_diaF[0]
    this.paper = new THREE.MeshStandardMaterial({
      map: ruledPaper(paper),
      color: new THREE.Color(2.2, 2.06, 1.74),
      roughness: 0.9,
      side: THREE.DoubleSide,
    })
    const sheet = () => {
      const geometry = new THREE.PlaneGeometry(1, h - 0.008, STRIPS, 1)
      litLike(this.paper, geometry, near, uniforms)
      const mesh = new THREE.Mesh(geometry, this.paper)
      mesh.frustumCulled = false
      this.base.add(mesh)
      return mesh
    }
    this.sheets = [sheet(), sheet()]
    this.leaves = Array.from({ length: LEAVES }, sheet)
    // the inner side of the cover was never lit while the book lay shut
    const inner = new THREE.PlaneGeometry(w - 0.006, h - 0.006)
      .rotateX(Math.PI / 2)
      .translate(w / 2, -0.0016, 0)
    litLike(this.paper, inner, near, uniforms)
    this.cover.add(new THREE.Mesh(inner, this.paper))
    this.pose()
  }

  /** A sheet from the fold: its angle at the fold, its bend and the height of the fold. */
  curl({ geometry }, angle, bend, y, dip = 0) {
    const { position, normal, uv } = geometry.attributes,
      long = this.w - 0.006,
      step = long / STRIPS
    let [x, up] = [0, 0]
    for (let i = 0; i <= STRIPS; i++) {
      const s = i / STRIPS,
        a = angle + bend * (s - 0.35),
        low = dip * Math.exp(-s * 13)
      for (const row of [0, 1]) {
        const n = row * (STRIPS + 1) + i
        position.setXYZ(n, this.fold + x, y + up - low, (row ? 0.5 : -0.5) * (this.h - 0.008))
        normal.setXYZ(n, -Math.sin(a), Math.cos(a), 0)
        uv.setX(n, angle > Math.PI / 2 ? 1 - s : s)
      }
      x += Math.cos(a) * step
      up += Math.sin(a) * step
    }
    position.needsUpdate = normal.needsUpdate = uv.needsUpdate = true
  }

  pose() {
    const { k, T } = this,
      cover = soft(0.1, 0.6, k),
      fall = soft(0.34, 0.66, k),
      half = soft(0.42, 0.98, k) * 0.5,
      inside = T - 0.0062
    // the spine lies down under the middle of the pages: both halves of the cover look out evenly
    this.fold = this.left - fall * T * 0.42
    this.right.position.x = this.fold - this.left
    this.other.position.x = this.fold + this.left
    this.clasp.rotation.z = -2.5 * soft(0, 0.17, k)
    this.spine.rotation.z = (fall * Math.PI) / 2
    this.cover.rotation.z = Math.PI * cover - (fall * Math.PI) / 2
    this.right.scale.y = 1 - half
    this.other.scale.y = Math.max(0.001, half)
    this.other.visible = half > 0.01
    const [r, l] = [0.003 + inside * (1 - half), 0.003 + inside * half]
    this.curl(this.sheets[0], 0, 0, r, 0.004 * half * 2)
    this.curl(this.sheets[1], Math.PI, 0, l, 0.004 * half * 2)
    this.sheets[0].visible = k > 0.02
    this.sheets[1].visible = half > 0.02
    this.leaves.forEach((leaf, i) => {
      const p = soft(0.36 + i * 0.055, 0.68 + i * 0.062, k)
      leaf.visible = p > 0.001 && p < 0.999
      if (!leaf.visible) return
      // a sheet lags behind the hand: it bends back on the way up and forward on the way down
      const lag = Math.sin(p * Math.PI) * (0.95 - i * 0.07) * (1 - 0.4 * soft(0.3, 0.7, p))
      this.curl(leaf, Math.PI * p, -lag, r + (l - r) * p + 0.0005 * i)
    })
  }

  get visible() {
    return this.base.visible
  }

  set visible(value) {
    for (const one of [this.base, ...this.back]) one.visible = value
  }

  /** One step to the open (1) or the shut (0) book; true when it is there. */
  show(to, dt) {
    const way = (to ? 1 : -1.35) * (dt / LENGTH)
    this.k = clamp(this.k + way)
    this.pose()
    return this.k === to
  }

  /** The open spread as the camera must see it. */
  get frame() {
    const { base } = this
    base.updateMatrixWorld()
    const axis = (i) => new THREE.Vector3().setFromMatrixColumn(base.matrixWorld, i).normalize()
    return {
      fold: new THREE.Vector3(this.left - this.T * 0.42, this.T * 0.5, 0).applyMatrix4(
        base.matrixWorld,
      ),
      right: axis(0),
      up: axis(2).negate(),
      normal: axis(1),
      w: this.w,
      h: this.h,
    }
  }
}
