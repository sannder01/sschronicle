// The low sun of the golden hour. It shines only through the window, so its shadow map covers just
// the opening: a millimetre per texel. The room is drawn into the map once, the things that move
// (the hero, his chair) are added in every frame. Shadows are sharp near the window frame and soft
// far from it. The same map cuts the beams in the air and lights the dust.
import * as THREE from 'three'

const STILL = 3, // layers of those who throw a shadow: furniture and the ones who move
  MOVES = 4

export const SUN = `
uniform sampler2D sunMap;uniform mat4 sunM;uniform vec3 sunDir;uniform vec3 sunC;uniform float sunK;uniform vec2 sunS;
float sunNoise(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec2 sunDisk(int i,float n,float f){float r=sqrt((float(i)+.5)/n),a=float(i)*2.39996323+f;return vec2(cos(a),sin(a))*r;}
bool sunOut(vec3 c){return c.x<0.||c.y<0.||c.x>1.||c.y>1.||c.z>1.;}
`
/** How much of the sun a point sees; sunS is the size of the light in the map and its depth range. */
export const SUN_SOFT = `
float sunLit(vec3 c){
  if(sunOut(c)) return 0.;
  float f=sunNoise(gl_FragCoord.xy)*6.2831853,far=0.,n=0.,wide=max(sunS.x*c.z,.0012);
  for(int i=0;i<8;i++){float d=textureLod(sunMap,c.xy+sunDisk(i,8.,f)*wide,0.).r;if(d<c.z){far+=d;n+=1.;}}
  if(n<.5) return 1.;
  float r=max(sunS.x*(c.z-far/n),.0007),s=0.;
  for(int i=0;i<18;i++) s+=step(c.z,textureLod(sunMap,c.xy+sunDisk(i,18.,f)*r,0.).r);
  return s/18.;
}
`
/** The cheap edge for a drawn figure. */
export const SUN_HARD = `
float sunHard(vec3 c){
  if(sunOut(c)) return 0.;
  float s=0.;
  for(int i=0;i<6;i++) s+=step(c.z,textureLod(sunMap,c.xy+sunDisk(i,6.,0.)*.0016,0.).r);
  return s/6.;
}
`

const depthTarget = (size) => {
  const target = new THREE.WebGLRenderTarget(size, size, {
    format: THREE.RedFormat,
    generateMipmaps: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  })
  target.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType)
  target.depthTexture.minFilter = target.depthTexture.magFilter = THREE.NearestFilter
  return target
}

export class Sun {
  /**
   * `look` is `{ dir, color, window: [x0, x1, z0, z1, y] }` in Blender's axes: the direction to the
   * sun, its light and the opening of the window. `room` is the size of the room.
   */
  constructor({ renderer, scene, uniforms, look, room, at, fine = true }) {
    this.renderer = renderer
    this.scene = scene
    this.uniforms = uniforms
    this.dirty = true
    this.power = 0
    const dir = at(...look.dir).normalize(),
      [x0, x1, z0, z1, y] = look.window,
      corners = [at(x0, y, z0), at(x1, y, z0), at(x0, y, z1), at(x1, y, z1)],
      middle = corners.reduce((sum, corner) => sum.add(corner), new THREE.Vector3()).divideScalar(4)
    const camera = (this.camera = new THREE.OrthographicCamera())
    camera.position.copy(middle).addScaledVector(dir, 1.2)
    camera.lookAt(middle)
    camera.updateMatrixWorld()
    const box = new THREE.Box3()
    for (const corner of corners) box.expandByPoint(corner.applyMatrix4(camera.matrixWorldInverse))
    Object.assign(camera, {
      left: box.min.x,
      right: box.max.x,
      bottom: box.min.y,
      top: box.max.y,
      near: 0.2,
      far: 7.4,
    })
    camera.updateProjectionMatrix()
    const size = fine ? 2048 : 1024
    this.still = depthTarget(size)
    this.live = depthTarget(size)
    this.paint = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })
    const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    uniforms.sunMap.value = this.live.depthTexture
    uniforms.sunM.value
      .copy(bias)
      .multiply(camera.projectionMatrix)
      .multiply(camera.matrixWorldInverse)
    uniforms.sunDir.value.copy(dir)
    uniforms.sunC.value.setRGB(...look.color)
    // half a degree of the real sun is too sharp for a hazy winter evening
    uniforms.sunS.value.set((0.0085 * (camera.far - camera.near)) / (camera.right - camera.left), 0)
    this.air = this.makeAir(room, fine)
    this.dust = this.makeDust(room, fine)
    scene.add(this.air, this.dust)
  }

  /** Who throws a shadow: `moves` are drawn anew in every frame. */
  cast(object, moves = false) {
    object.traverse((mesh) => {
      if (!mesh.isMesh || mesh.userData.noShadow) return
      mesh.layers.disable(moves ? STILL : MOVES)
      mesh.layers.enable(moves ? MOVES : STILL)
    })
  }

  makeAir(room, fine) {
    const n = fine ? 26 : 10,
      from = 0.35,
      step = 5.2 / n,
      position = [],
      depth = [],
      index = []
    for (let i = n - 1; i >= 0; i--) {
      const at = position.length / 3
      position.push(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0)
      for (let k = 0; k < 4; k++) depth.push(from + step * i)
      index.push(at, at + 1, at + 2, at, at + 2, at + 3)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setAttribute('far', new THREE.Float32BufferAttribute(depth, 1))
    geometry.setIndex(index)
    const air = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: {
          ...this.uniforms,
          eye: { value: new THREE.Matrix4() },
          size: { value: new THREE.Vector3(room.w, room.h, room.l) },
          gap: { value: step },
          time: { value: 0 },
        },
        vertexShader: `attribute float far;varying vec3 vV;varying float vD;
void main(){vV=vec3(position.xy*far/vec2(projectionMatrix[0][0],projectionMatrix[1][1]),-far);vD=far;gl_Position=projectionMatrix*vec4(vV,1.);}`,
        fragmentShader: `${SUN}
uniform mat4 eye;uniform vec3 size;uniform float gap;uniform float time;varying vec3 vV;varying float vD;
void main(){
  float j=sunNoise(gl_FragCoord.xy+vD*37.)-.5;
  vec3 v=vV*(1.+j*gap/vD),w=(eye*vec4(v,1.)).xyz;
  if(w.x<0.||w.x>size.x||w.y<0.||w.y>size.y||w.z<-size.z-.25||w.z>.6) discard;
  vec3 c=(sunM*vec4(w,1.)).xyz;
  if(sunOut(c)||textureLod(sunMap,c.xy,0.).r<c.z) discard;
  float k=dot(normalize((eye*vec4(v,0.)).xyz),sunDir);
  float mist=.72+.28*sin(w.x*3.1+time*.11+sin(w.y*2.3-time*.17)*1.4)*sin(w.y*2.7+w.z*1.9-time*.13);
  float glow=(.30+.70*pow(max(k,0.),3.))*mist*smoothstep(.1,.8,vD)*gap;
  gl_FragColor=vec4(vec3(1.,.66,.36)*glow*sunK*1.5,1.);
}`,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneMinusDstColorFactor,
        blendDst: THREE.OneFactor,
      }),
    )
    air.frustumCulled = false
    air.renderOrder = 60
    air.visible = false
    air.userData.noShadow = true
    return air
  }

  makeDust(room, fine) {
    const n = fine ? 420 : 140,
      place = new Float32Array(n * 3),
      seed = new Float32Array(n)
    // a golden-ratio sequence spreads the specks evenly without a random look
    for (let i = 0; i < n; i++) {
      place.set([(i * 0.8191725) % 1, (i * 0.6710436) % 1, (i * 0.5497004) % 1], i * 3)
      seed[i] = (i * 0.7548776) % 1
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(place, 3))
    geometry.setAttribute('seed', new THREE.BufferAttribute(seed, 1))
    const dust = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: {
          ...this.uniforms,
          size: { value: new THREE.Vector3(room.w, room.h, room.l) },
          time: { value: 0 },
          high: { value: 1 },
        },
        vertexShader: `${SUN.replace(/float sunNoise[\s\S]*?\n/, '')}
uniform vec3 size;uniform float time;uniform float high;attribute float seed;varying float vA;
void main(){
  vec3 p=fract(position+vec3(.0021,-.0009,.0016)*time*(.6+seed)+vec3(sin(time*.21+seed*40.),sin(time*.17+seed*70.),cos(time*.19+seed*55.))*.012);
  vec3 w=vec3(p.x*size.x,p.y*size.y,.5-p.z*(size.z+.5));
  vec3 c=(sunM*vec4(w,1.)).xyz;
  float lit=sunOut(c)?0.:step(c.z,textureLod(sunMap,c.xy,0.).r);
  vec4 v=viewMatrix*vec4(w,1.);
  vA=lit*(.35+.65*fract(seed*91.7))*smoothstep(.12,.5,-v.z)*(.7+.3*sin(time*(1.+seed)+seed*30.));
  gl_PointSize=vA>0.?clamp(high*(.0011+.0016*seed)/-v.z,1.2,7.):0.;
  gl_Position=projectionMatrix*v;
}`,
        fragmentShader: `uniform float sunK;varying float vA;
void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(1.,.82,.58)*vA*sunK*(1.-smoothstep(.2,1.,d))*.85,1.);}`,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    dust.frustumCulled = false
    dust.renderOrder = 61
    dust.visible = false
    dust.userData.noShadow = true
    return dust
  }

  draw(target, layer) {
    const { renderer, scene, camera } = this,
      before = renderer.getRenderTarget(),
      environment = scene.environment
    camera.layers.set(layer)
    scene.overrideMaterial = this.paint
    scene.environment = null
    renderer.setRenderTarget(target)
    if (layer === STILL) renderer.clear()
    renderer.render(scene, camera)
    renderer.setRenderTarget(before)
    scene.overrideMaterial = null
    scene.environment = environment
  }

  /**
   * Before the frame: `showAll` makes hidden walls and the hero visible, because a wall that the
   * viewer does not see still stops the light.
   */
  update(time, camera, showAll) {
    const on = this.power > 0.001
    this.uniforms.sunK.value = this.power
    this.air.visible = this.dust.visible = false
    if (!on) return
    showAll()
    if (this.dirty) {
      this.dirty = false
      this.draw(this.still, STILL)
      // the other target must exist before something is copied into it
      this.draw(this.live, MOVES)
    }
    this.renderer.copyTextureToTexture(this.still.depthTexture, this.live.depthTexture)
    this.draw(this.live, MOVES)
    this.air.visible = this.dust.visible = true
    camera.updateMatrixWorld()
    this.air.material.uniforms.eye.value.copy(camera.matrixWorld)
    this.air.material.uniforms.time.value = this.dust.material.uniforms.time.value = time
    this.dust.material.uniforms.high.value =
      this.renderer.domElement.height * camera.projectionMatrix.elements[5]
  }
}

/** Uniforms shared by everything that the sun touches. */
export const sunUniforms = () => ({
  sunMap: { value: null },
  sunM: { value: new THREE.Matrix4() },
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  sunC: { value: new THREE.Color(0, 0, 0) },
  sunK: { value: 0 },
  sunS: { value: new THREE.Vector2(0.01, 0) },
})
