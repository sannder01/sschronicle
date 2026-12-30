// A true mirror without a texture: the reflected scene is drawn straight into the frame, inside
// the rectangle of the glass, then the glass itself fills the depth and the usual scene goes around
// it. The reflection has the same sharpness and colours as the room.
import * as THREE from 'three'
const V = THREE.Vector3,
  V4 = THREE.Vector4
export class Mirror {
  constructor(mesh, S, R) {
    mesh.updateWorldMatrix(true, false)
    const g = mesh.geometry,
      p = g.attributes.position,
      q = []
    for (let i = 0; i < p.count; i++)
      q.push(new V().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld))
    const c = (this.c = q.reduce((a, b) => a.add(b), new V()).divideScalar(q.length))
    const e1 = q[1].clone().sub(q[0]),
      e2 = q[2].clone().sub(q[0])
    this.n = e1.cross(e2).normalize()
    if (this.n.x > 0) this.n.negate()
    this.q = q.slice(0, 4)
    const ix = g.index ? g.index.clone() : null,
      pos = new THREE.Float32BufferAttribute(
        q.flatMap((v) => v.toArray()),
        3,
      ),
      mk = () => {
        const b = new THREE.BufferGeometry()
        b.setAttribute('position', pos)
        if (ix) b.setIndex(ix)
        return b
      }
    this.mask = new THREE.Mesh(
      mk(),
      new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }),
    )
    this.mask.renderOrder = -1000
    this.tint = new THREE.Mesh(
      mk(),
      new THREE.MeshBasicMaterial({
        color: 0x8fa6a0,
        transparent: true,
        opacity: 0.07,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    )
    this.tint.position.copy(this.n).multiplyScalar(0.0006)
    this.bg = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
      ),
      new THREE.ShaderMaterial({
        uniforms: { c: { value: new THREE.Color() } },
        vertexShader: 'void main(){gl_Position=vec4(position.xy,1.,1.);}',
        fragmentShader:
          'uniform vec3 c;void main(){gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n}',
        depthWrite: false,
      }),
    )
    this.bg.renderOrder = -999
    for (const m of [this.mask, this.tint, this.bg]) {
      m.frustumCulled = false
      S.add(m)
    }
    mesh.visible = false
    mesh.removeFromParent()
    this.cam = new THREE.PerspectiveCamera()
    this.fr = new THREE.Frustum()
    this.bx = new THREE.Box3().setFromPoints(this.q)
    const gl = R.getContext(),
      ff = gl.frontFace.bind(gl)
    let last = gl.CCW,
      inv = false
    const put = () => ff(inv ? (last === gl.CW ? gl.CCW : gl.CW) : last)
    gl.frontFace = (m) => {
      last = m
      put()
    }
    this.flip = (v) => {
      inv = v
      put()
    }
  }
  rect(C, w, h) {
    let a = 1,
      b = 1,
      c = -1,
      d = -1
    const p = new V4()
    for (const q of this.q) {
      p.set(q.x, q.y, q.z, 1).applyMatrix4(C.matrixWorldInverse).applyMatrix4(C.projectionMatrix)
      if (p.w <= C.near) return [0, 0, w, h]
      const x = p.x / p.w,
        y = p.y / p.w
      a = Math.min(a, x)
      b = Math.min(b, y)
      c = Math.max(c, x)
      d = Math.max(d, y)
    }
    a = Math.max(-1, a)
    b = Math.max(-1, b)
    c = Math.min(1, c)
    d = Math.min(1, d)
    if (c <= a || d <= b) return null
    const x = Math.floor(((a + 1) / 2) * w) - 1,
      y = Math.floor(((b + 1) / 2) * h) - 1
    return [x, y, Math.ceil(((c + 1) / 2) * w) + 1 - x, Math.ceil(((d + 1) / 2) * h) + 1 - y]
  }
  draw(R, S, C, before, after) {
    C.updateMatrixWorld()
    const cp = new V().setFromMatrixPosition(C.matrixWorld),
      sz = R.getSize(new THREE.Vector2()),
      n = this.n
    let r = null
    if (cp.clone().sub(this.c).dot(n) > 0.005) {
      this.fr.setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(C.projectionMatrix, C.matrixWorldInverse),
      )
      if (this.fr.intersectsBox(this.bx)) r = this.rect(C, sz.x, sz.y)
    }
    R.setScissorTest(false)
    R.clear()
    this.on = !!r
    if (r) {
      const O = this.cam,
        rf = (v) => v.reflect(n),
        rot = new THREE.Matrix4().extractRotation(C.matrixWorld),
        vp = rf(this.c.clone().sub(cp)).negate().add(this.c),
        lk = new V(0, 0, -1).applyMatrix4(rot).add(cp),
        tg = rf(this.c.clone().sub(lk)).negate().add(this.c)
      O.position.copy(vp)
      O.up.set(0, 1, 0).applyMatrix4(rot).reflect(n)
      O.lookAt(tg)
      O.near = C.near
      O.far = C.far
      O.updateMatrixWorld()
      O.projectionMatrix.copy(C.projectionMatrix)
      const pl = new THREE.Plane()
          .setFromNormalAndCoplanarPoint(n, this.c)
          .applyMatrix4(O.matrixWorldInverse),
        k = new V4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant),
        e = O.projectionMatrix.elements,
        Q = new V4(
          (Math.sign(k.x) + e[8]) / e[0],
          (Math.sign(k.y) + e[9]) / e[5],
          -1,
          (1 + e[10]) / e[14],
        )
      k.multiplyScalar(2 / k.dot(Q))
      e[2] = k.x
      e[6] = k.y
      e[10] = k.z + 1 - 0.0002
      e[14] = k.w
      for (const i of [0, 4, 8, 12]) e[i] *= -1
      O.projectionMatrixInverse.copy(O.projectionMatrix).invert()
      this.mask.visible = this.tint.visible = this.bg.visible = false
      before()
      R.setScissor(...r)
      R.setScissorTest(true)
      this.flip(true)
      R.render(S, O)
      this.flip(false)
      R.clearDepth()
      R.setScissorTest(false)
    }
    this.mask.visible = this.tint.visible = this.on
    this.bg.visible = true
    after()
    R.render(S, C)
  }
}
