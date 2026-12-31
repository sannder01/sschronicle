// What is behind the window. The yard (yard/) is a scene of its own: it is drawn into a picture, and
// a sheet in the opening of the window shows that picture like a portal. The same picture fills the
// whole screen when one looks out. The mirror gets a still view taken from the middle of the room.
import * as THREE from 'three'
import { at, pause } from './baked.js'

const V4 = new THREE.Vector4(),
  SIZE = new THREE.Vector2()

// the yard keeps its own film curve (ACES), the room has another one
const FRAGMENT = `
uniform sampler2D view;uniform sampler2D photo;uniform vec2 size;uniform float ready;uniform float asPhoto;uniform vec3 plain;
varying vec2 vUv;
vec3 curve(vec3 v){return (v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081);}
vec3 film(vec3 c){
  const mat3 I=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);
  const mat3 O=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
  return clamp(O*curve(I*(c/.6)),0.,1.);
}
void main(){
  vec3 c=asPhoto>.5?texture2D(photo,vUv).rgb:texture2D(view,gl_FragCoord.xy/size).rgb;
  gl_FragColor=vec4(mix(plain,film(max(c,0.)),ready),1.);
  #include <colorspace_fragment>
}`

const picture = (w, h, samples) =>
  new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples })

export class Outside {
  /** `sheet` is `{ at, size }` in Blender's axes: the opening of the window. */
  constructor({ renderer, scene, sheet, fine, motion }) {
    Object.assign(this, { renderer, fine, motion, yard: null, asked: null, time: 0, wide: false })
    const [w, h] = sheet.size,
      place = at(...sheet.at)
    this.place = place
    this.half = [w / 2, h / 2]
    this.corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, y]) => new THREE.Vector3(place.x + (x * w) / 2, place.y + (y * h) / 2, place.z))
    this.box = new THREE.Box3().setFromPoints(this.corners)
    this.view = picture(4, 4, fine ? 4 : 2)
    this.photo = picture(fine ? 640 : 384, fine ? 800 : 480, 0)
    this.camera = new THREE.PerspectiveCamera()
    this.frustum = new THREE.Frustum()
    const uniforms = {
      view: { value: this.view.texture },
      photo: { value: this.photo.texture },
      size: { value: new THREE.Vector2(1, 1) },
      ready: { value: 0 },
      asPhoto: { value: 0 },
      plain: { value: new THREE.Color(1, 1, 1) },
    }
    this.uniforms = uniforms
    this.sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader:
          'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: FRAGMENT,
        toneMapped: false,
      }),
    )
    this.sheet.position.copy(place)
    this.cover = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}',
        fragmentShader: FRAGMENT,
        toneMapped: false,
        depthWrite: false,
        depthTest: false,
      }),
    )
    this.cover.renderOrder = -2000
    for (const mesh of [this.sheet, this.cover]) mesh.frustumCulled = false
    this.sheet.userData.noShadow = true
    scene.add(this.sheet)
  }

  /** The yard is heavy, so it is made after the room is already on the screen. */
  load() {
    return (this.asked ??= this.make().catch((error) => {
      this.failed = true
      console.error('[Room] yard', error)
    }))
  }

  async make() {
    const { createYard } = await import('./yard/yard.js')
    if (this.gone) return null
    const yard = await createYard({
      renderer: this.renderer,
      quality: this.fine ? 'high' : 'low',
      motion: this.motion,
      pause,
    })
    if (!this.gone) {
      const [day, night, golden] = this.mood ?? [1, 0, 0]
      yard.setMood({ day, night, golden })
      await yard.prepare(this.camera, this.view)
    }
    if (this.gone) {
      yard.dispose()
      return null
    }
    this.yard = yard
    this.setMood(this.mood ?? [1, 0, 0])
    return yard
  }

  /** Weights of the day, the evening and the sunset. */
  setMood([day, night, golden]) {
    this.mood = [day, night, golden]
    this.yard?.setMood({ day, night, golden })
    this.stale = 0.4
  }

  /** The rectangle of the window on the screen, or null when it is not seen. */
  rect(camera, w, h) {
    this.frustum.setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    if (!this.frustum.intersectsBox(this.box)) return null
    let [a, b, c, d] = [1, 1, -1, -1]
    for (const corner of this.corners) {
      V4.set(corner.x, corner.y, corner.z, 1)
        .applyMatrix4(camera.matrixWorldInverse)
        .applyMatrix4(camera.projectionMatrix)
      if (V4.w <= camera.near) return [0, 0, w, h]
      a = Math.min(a, V4.x / V4.w)
      b = Math.min(b, V4.y / V4.w)
      c = Math.max(c, V4.x / V4.w)
      d = Math.max(d, V4.y / V4.w)
    }
    const x0 = Math.max(0, Math.floor(((a + 1) / 2) * w) - 2),
      y0 = Math.max(0, Math.floor(((b + 1) / 2) * h) - 2),
      x1 = Math.min(w, Math.ceil(((c + 1) / 2) * w) + 2),
      y1 = Math.min(h, Math.ceil(((d + 1) / 2) * h) + 2)
    return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null
  }

  /** The view for the mirror: the frame of the photo is exactly the opening. */
  shoot() {
    const own = this.camera,
      eye = new THREE.Vector3(1.35, 1.45, -2.1),
      far = eye.z - this.place.z,
      k = 0.3 / far,
      [w, h] = this.half
    own.position.copy(eye)
    own.quaternion.identity()
    own.updateMatrixWorld()
    own.projectionMatrix.makePerspective(
      (this.place.x - w - eye.x) * k,
      (this.place.x + w - eye.x) * k,
      (this.place.y + h - eye.y) * k,
      (this.place.y - h - eye.y) * k,
      0.3,
      650,
    )
    own.projectionMatrixInverse.copy(own.projectionMatrix).invert()
    this.yard.render(own, this.photo)
    this.old = 0
  }

  /** Before the frame of the room: the yard goes into its picture. `out`: he looks out of the window. */
  draw(camera, dt, out) {
    // past the plane of the window there is nothing but the yard. The overview goes there too, but it
    // looks back at the room
    const past = camera.position.z < this.place.z + 0.03
    this.wide = past && !!out
    this.uniforms.asPhoto.value = 0
    if (!this.yard) return
    this.time += dt
    this.old = (this.old ?? 99) + dt
    this.uniforms.ready.value = Math.min(1, this.uniforms.ready.value + dt * 1.6)
    if (this.stale > 0) {
      this.stale -= dt
      if (this.stale <= 0) this.old = 99
    }
    if (this.old > 20) this.shoot()
    const size = this.renderer.getDrawingBufferSize(SIZE),
      k = this.fine ? 1 : 0.7,
      w = Math.round(size.x * k),
      h = Math.round(size.y * k)
    this.uniforms.size.value.copy(size)
    const rect = this.wide ? [0, 0, w, h] : past ? null : this.rect(camera, w, h)
    this.seen = !!rect
    if (!rect) return
    if (this.view.width !== w || this.view.height !== h) this.view.setSize(w, h)
    const own = this.camera
    own.position.setFromMatrixPosition(camera.matrixWorld)
    own.quaternion.setFromRotationMatrix(camera.matrixWorld)
    Object.assign(own, { fov: camera.fov, aspect: camera.aspect, near: 0.3, far: 650 })
    own.updateProjectionMatrix()
    own.updateMatrixWorld()
    this.yard.update(this.time, Math.min(dt, 0.05), own)
    this.view.scissor.set(...rect)
    this.view.scissorTest = true
    this.yard.render(own, this.view)
  }
}
