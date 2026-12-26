// The matter itself: one canvas, one InstancedMesh, a few thousand cubes. A form is a set of
// places (see forms/); the video card carries every cube from its old place to the new one,
// the page only moves one number from 0 to 1. Nothing is drawn while nothing moves.
import {
  AmbientLight,
  BackSide,
  Color,
  DirectionalLight,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RGBADepthPacking,
  Scene,
  ShadowMaterial,
  SphereGeometry,
  Vector3,
  Vector4,
  WebGLRenderer,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { turn } from './forms/builder.js'

/** What the scene costs, from an ordinary PC down to a weak phone. */
export const LEVELS = [
  { count: 900, dpr: 1, shadow: 0 },
  { count: 1500, dpr: 1, shadow: 512 },
  { count: 1500, dpr: 1.5, shadow: 1024 },
  { count: 2600, dpr: 1.5, shadow: 1024 },
  { count: 4000, dpr: 1.5, shadow: 1024 },
  { count: 4000, dpr: 2, shadow: 2048 },
]
export const MORPH_MS = 800
const LIVE = { none: 0, breathe: 1, wave: 2, liquid: 3, pages: 4, twinkle: 5, drift: 6 }
const EASE = { smooth: 0, snap: 1, float: 2, fall: 3 }
const STAGGER = 0.42

const HEAD = /* glsl */ `
attribute vec4 aPos;
attribute vec4 aScl;
attribute vec4 aRot;
uniform float uT;
uniform float uTime;
uniform float uEnergy;
uniform int uEase;
uniform vec4 uPath;   // scatter, lift, swirl, funnel
uniform vec2 uLive;   // kind, amount
uniform vec3 uCentre;
uniform float uReach;
uniform vec3 uRayFrom;
uniform vec3 uRayDir;
uniform float uPush;
uniform vec4 uPick;   // group now, how much, group before, how much
uniform vec3 uPickMove;
varying vec2 vTone;
varying float vMix;
varying float vOpen;
varying float vGrain;
varying float vLow;
vec3 spin(vec4 q, vec3 v){ return v + 2.0*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
float easing(float p){
  if(uEase==1){ float c=1.35; float k=p-1.0; return 1.0+(c+1.0)*k*k*k+c*k*k; }
  if(uEase==2){ return 0.5-0.5*cos(3.14159265*p); }
  if(uEase==3){ return p*p; }
  return p<0.5 ? 4.0*p*p*p : 1.0-pow(-2.0*p+2.0,3.0)*0.5;
}
void place(in vec3 local, out vec3 where, out vec4 q){
  vec4 a=instanceMatrix[0], sa=instanceMatrix[1], qa=instanceMatrix[2], seed=instanceMatrix[3];
  float p=clamp((uT-seed.x*${STAGGER.toFixed(2)})/${(1 - STAGGER).toFixed(2)},0.0,1.0);
  float e=easing(p), bump=4.0*p*(1.0-p);
  vec3 way=aPos.xyz-a.xyz;
  float far=min(length(way),uReach*0.9);
  vec4 qb=vec4(aRot.xyz,sqrt(max(0.0,1.0-dot(aRot.xyz,aRot.xyz))));
  if(dot(qa,qb)<0.0) qb=-qb;
  q=normalize(mix(qa,qb,clamp(e,0.0,1.0)));
  vec3 dir=normalize(vec3(sin(seed.y*39.7),cos(seed.y*71.3),sin(seed.z*53.1))+0.0001);
  float spinBy=bump*min(far*0.4,3.0)*uPath.x*2.0;
  if(spinBy>0.001){ vec4 t=vec4(dir*sin(spinBy*0.5),cos(spinBy*0.5));
    q=normalize(vec4(t.w*q.xyz+q.w*t.xyz+cross(t.xyz,q.xyz), t.w*q.w-dot(t.xyz,q.xyz))); }
  vec3 pos=mix(a.xyz,aPos.xyz,e);
  pos+=dir*far*bump*uPath.x;
  pos.y+=far*bump*uPath.y;
  vec3 mid=pos-uCentre;
  pos+=cross(vec3(0.0,1.0,0.0),mid)*bump*uPath.z*min(far/uReach,1.0);
  pos.xz=mix(pos.xz,uCentre.xz,bump*uPath.w*min(1.0,far));
  vec3 size=mix(sa.xyz,aScl.xyz,clamp(e,0.0,1.0))*(1.0-0.34*bump*min(1.0,far*0.5));
  float still=1.0-bump*min(1.0,far);
  float live=uEnergy*uLive.y*still;
  int kind=int(uLive.x+0.5);
  if(live>0.0001){
    vec3 o=pos-uCentre;
    if(kind==1) pos+=normalize(o+0.0001)*sin(uTime*1.5-length(o)*0.42+seed.y*0.7)*live*uReach*0.1;
    else if(kind==2) pos.y+=sin(o.x*0.34-uTime*1.7+o.z*0.18)*live*uReach*0.1*smoothstep(0.0,3.0,pos.y-(uCentre.y-uReach*0.5));
    else if(kind==3){ if(aPos.w>0.4) pos.y+=(sin(o.x*0.55+uTime*2.2)+sin(o.z*0.6-uTime*1.7))*live*uReach*0.05*smoothstep(-0.6,0.4,o.y/uReach); }
    else if(kind==4) pos.y+=sin(uTime*1.4+abs(o.x)*0.22)*abs(o.x)*live*0.12;
    else if(kind==5) size*=1.0+live*sin(uTime*2.4+seed.y*40.0);
    else if(kind==6) pos+=vec3(sin(uTime*0.9+seed.y*6.3),cos(uTime*0.8+seed.z*6.3),sin(uTime*0.7+seed.y*9.0))*live*uReach*0.03;
  }
  if(uPush>0.0001){
    vec3 to=pos-uRayFrom; vec3 off=to-uRayDir*dot(to,uRayDir);
    float d=length(off)/(uReach*0.2);
    float k=exp(-d*d)*uPush*still;
    pos+=normalize(off+0.0001)*k*uReach*0.055; size*=1.0-0.16*k;
  }
  float g=aRot.w;
  if(g!=0.0){
    if(abs(g-uPick.x)<0.5) pos+=uPickMove*uPick.y;
    if(abs(g-uPick.z)<0.5) pos+=uPickMove*uPick.w;
  }
  where=pos+spin(q,local*size);
}
`

const SHARED_VERTEX = /* glsl */ `
  vec3 mPos; vec4 mRot;
  place(position,mPos,mRot);
`

// a cube's colour: its own tone, how open to the light it is, a little grain between cubes
const FRAGMENT_HEAD = /* glsl */ `
uniform vec3 uBase; uniform vec3 uInk; uniform vec3 uAccent; uniform vec3 uOwn[8]; uniform float uGlow;
varying vec2 vTone; varying float vMix; varying float vOpen; varying float vGrain; varying float vLow;
vec4 toned(float t){
  if(t>9.5){ float k=floor(t-10.0+0.01); vec3 c=uOwn[0];
    for(int i=0;i<8;i++) if(float(i)==k) c=uOwn[i];
    // a varying of 14 may arrive as 13.9999: only the middle of the fraction means "lit"
    return vec4(c, abs(fract(t)-0.5)<0.25?1.0:0.0); }
  if(t<0.0) return vec4(mix(uBase,uInk,clamp(-t,0.0,1.0)),0.0);
  return vec4(mix(uBase,uAccent,clamp(t,0.0,1.0)),clamp(t-1.0,0.0,1.0));
}
`

function studio() {
  // a photographer's room: a big soft ceiling, one window at the side, a pale floor
  const room = new Scene()
  const shell = new Mesh(
    new SphereGeometry(50, 32, 16),
    new MeshBasicMaterial({ side: BackSide, vertexColors: false, color: 0xffffff }),
  )
  shell.material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDir;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDir=normalize(position);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDir;')
      .replace(
        '#include <dithering_fragment>',
        `vec3 d=normalize(vDir);
         float up=smoothstep(-0.35,0.9,d.y);
         vec3 c=mix(vec3(0.34,0.345,0.36),vec3(1.02,1.03,1.05),up);
         c+=vec3(2.6,2.5,2.35)*smoothstep(0.86,0.97,dot(d,normalize(vec3(0.7,0.65,0.5))));
         c+=vec3(0.9,1.0,1.15)*smoothstep(0.88,0.99,dot(d,normalize(vec3(-0.95,0.25,0.15))));
         gl_FragColor=vec4(c,1.0);`,
      )
  }
  room.add(shell)
  return room
}

const smooth = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const mix = (a, b, t) => a + (b - a) * t

/** How far a turned box reaches to the side and up, as the camera sees it. */
function spread(rot, scl, k, right, up) {
  const long = Math.max(scl[k], scl[k + 1], scl[k + 2])
  if (long < 1.6) return [long * 0.6, long * 0.6]
  const q = [rot[k], rot[k + 1], rot[k + 2], rot[k + 3]]
  let side = 0,
    high = 0
  for (let a = 0; a < 3; a++) {
    const [x, y, z] = turn(q, a === 0 ? 1 : 0, a === 1 ? 1 : 0, a === 2 ? 1 : 0),
      half = scl[k + a] / 2
    side += Math.abs(x * right[0] + y * right[1] + z * right[2]) * half
    high += Math.abs(x * up[0] + y * up[1] + z * up[2]) * half
  }
  return [side, high]
}

/**
 * Is there a video card to draw with? Drawing in software would take the processor from the
 * page itself, so it counts as "no" unless it was asked for (the trial page, tests).
 */
export function supported(software = false) {
  try {
    const canvas = document.createElement('canvas'),
      gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: !software })
    if (!gl) return false
    // some browsers draw in software and don't mention it
    const info = gl.getExtension('WEBGL_debug_renderer_info'),
      card = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return software || !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(card)
  } catch {
    return false
  }
}

/** A first guess at what this device can take; the running scene corrects it by itself. */
export function guessLevel() {
  const touch = matchMedia('(hover: none) and (pointer: coarse)').matches,
    cores = navigator.hardwareConcurrency || 4,
    memory = navigator.deviceMemory || 8
  if (touch) return cores >= 6 ? 2 : 1
  if (cores <= 4 || memory <= 4) return 3
  return 5
}

export class Matter {
  constructor(canvas, { level = guessLevel(), fixed = false, still = () => false, onLevel } = {}) {
    this.canvas = canvas
    this.level = Math.max(0, level)
    this.fixed = fixed // the count never adapts: tests and screenshots
    // drawing in software: one frame for each change, or the page itself would stutter
    this.calm = level < 0
    this.still = () => this.calm || still() // or Chronicle's own setting switched motion off
    this.onLevel = onLevel
    const renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
    renderer.toneMapping = NeutralToneMapping
    renderer.shadowMap.type = PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.setClearColor(0x000000, 0)
    this.renderer = renderer
    this.scene = new Scene()
    this.camera = new PerspectiveCamera(24, 1, 1, 2000)
    const pmrem = new PMREMGenerator(renderer),
      room = studio()
    this.env = pmrem.fromScene(room, 0.03).texture
    room.children[0].geometry.dispose()
    room.children[0].material.dispose()
    pmrem.dispose()
    this.scene.environment = this.env
    this.key = new DirectionalLight(0xffffff, 2)
    this.key.shadow.bias = -0.0006
    this.key.shadow.normalBias = 0.05
    this.key.shadow.radius = 3
    this.fill = new AmbientLight(0xffffff, 0)
    this.scene.add(this.key, this.key.target, this.fill)
    this.floor = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: 0.2 }))
    this.floor.rotation.x = -Math.PI / 2
    this.floor.receiveShadow = true
    this.scene.add(this.floor)

    this.u = {
      uT: { value: 1 },
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uEase: { value: 0 },
      uPath: { value: new Vector4(0.1, 0.1, 0.4, 0) },
      uLive: { value: { x: 0, y: 0 } },
      uCentre: { value: new Vector3() },
      uReach: { value: 20 },
      uRayFrom: { value: new Vector3() },
      uRayDir: { value: new Vector3(0, 0, -1) },
      uPush: { value: 0 },
      uPick: { value: new Vector4(0, 0, 0, 0) },
      uPickMove: { value: new Vector3(0, 1.4, 0) },
      uBase: { value: new Color('#e9e6e1') },
      uInk: { value: new Color('#2a2b2f') },
      uAccent: { value: new Color('#2f4bd8') },
      uOwn: { value: Array.from({ length: 8 }, () => new Color('#888888')) },
      uGlow: { value: 1 },
    }
    this.material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0 })
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.u)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${HEAD}`)
        .replace(
          '#include <beginnormal_vertex>',
          `${SHARED_VERTEX}
           vec3 objectNormal=spin(mRot,normal);
           vTone=vec2(instanceMatrix[0].w,aPos.w);
           float mp=clamp((uT-instanceMatrix[3].x*${STAGGER.toFixed(2)})/${(1 - STAGGER).toFixed(2)},0.0,1.0);
           vMix=mp*mp*(3.0-2.0*mp);
           vOpen=mix(instanceMatrix[1].w,aScl.w,vMix);
           vGrain=instanceMatrix[3].z;
           vLow=position.y;`,
        )
        .replace(
          '#include <defaultnormal_vertex>',
          'vec3 transformedNormal=normalMatrix*objectNormal;',
        )
        .replace('#include <begin_vertex>', 'vec3 transformed=mPos;')
        .replace(
          '#include <project_vertex>',
          'vec4 mvPosition=modelViewMatrix*vec4(transformed,1.0); gl_Position=projectionMatrix*mvPosition;',
        )
        .replace(
          '#include <worldpos_vertex>',
          'vec4 worldPosition=modelMatrix*vec4(transformed,1.0);',
        )
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}`)
        .replace(
          '#include <color_fragment>',
          `vec4 mTone=mix(toned(vTone.x),toned(vTone.y),vMix);
           float mOpen=clamp(vOpen,0.0,1.0);
           diffuseColor.rgb=mTone.rgb*(0.965+0.07*fract(vGrain*7.13));
           diffuseColor.rgb*=mix(0.42,1.0,mOpen)*mix(0.86,1.0,smoothstep(-0.5,0.35,vLow));`,
        )
        .replace(
          '#include <aomap_fragment>',
          `float mAo=mix(0.3,1.0,mOpen);
           reflectedLight.indirectDiffuse*=mAo; reflectedLight.indirectSpecular*=mAo*mAo;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance+=mTone.rgb*mTone.a*uGlow;',
        )
    }
    this.depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
    this.depth.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.u)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${HEAD}`)
        .replace('#include <begin_vertex>', `${SHARED_VERTEX}\nvec3 transformed=mPos;`)
        .replace(
          '#include <project_vertex>',
          'vec4 mvPosition=modelViewMatrix*vec4(transformed,1.0); gl_Position=projectionMatrix*mvPosition;',
        )
    }

    this.stage = { x: 0, y: 0, w: 1, h: 1 }
    this.view = null
    this.pointer = { x: 0, y: 0, sx: 0, sy: 0, inside: false, push: 0 }
    this.energy = 0
    this.time = 0
    this.pick = { now: 0, amount: 0, before: 0, fade: 0 }
    this.frames = []
    this.fps = 0
    this.slow = 0
    this.fresh = 4 // frames that still compile shaders and say nothing about speed
    this.heavy = 0
    this.raf = 0
    this.last = 0
    this.width = 1
    this.height = 1
    this.tick = this.tick.bind(this)
    this.onHide = () => {
      if (document.hidden) this.sleep()
      else this.wake()
    }
    document.addEventListener('visibilitychange', this.onHide)
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault()
      this.sleep()
    })
    canvas.addEventListener('webglcontextrestored', () => this.wake())
    this.makeMesh()
  }

  get count() {
    return LEVELS[this.level].count
  }

  makeMesh() {
    const count = this.count,
      level = LEVELS[this.level]
    if (this.mesh) {
      this.scene.remove(this.mesh)
      this.mesh.geometry.dispose()
      this.mesh.dispose()
    }
    const geometry = new RoundedBoxGeometry(1, 1, 1, 1, 0.075)
    geometry.deleteAttribute('uv')
    this.aPos = new InstancedBufferAttribute(new Float32Array(count * 4), 4)
    this.aScl = new InstancedBufferAttribute(new Float32Array(count * 4), 4)
    this.aRot = new InstancedBufferAttribute(new Float32Array(count * 4), 4)
    geometry.setAttribute('aPos', this.aPos)
    geometry.setAttribute('aScl', this.aScl)
    geometry.setAttribute('aRot', this.aRot)
    const mesh = new InstancedMesh(geometry, this.material, count)
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.customDepthMaterial = this.depth
    const from = mesh.instanceMatrix.array
    for (let i = 0; i < count; i++) {
      const k = i * 16
      from[k + 11] = 1 // quaternion w
      // the delay, and two numbers that tell cubes apart
      const h = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1,
        g = Math.abs(Math.sin(i * 78.233) * 12543.123) % 1
      from[k + 12] = h
      from[k + 13] = h
      from[k + 14] = g
    }
    this.mesh = mesh
    this.scene.add(mesh)
    this.form = null
    this.renderer.shadowMap.enabled = level.shadow > 0
    this.key.castShadow = level.shadow > 0
    if (level.shadow) {
      this.key.shadow.mapSize.set(level.shadow, level.shadow)
      this.key.shadow.map?.dispose()
      this.key.shadow.map = null
    }
    this.floor.visible = level.shadow > 0
    this.material.needsUpdate = true
    this.resize(this.width, this.height)
  }

  resize(width, height) {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    const dpr = Math.min(window.devicePixelRatio || 1, LEVELS[this.level].dpr)
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(this.width, this.height, false)
    this.invalidate()
  }

  /** Where on the screen the form should stand, in CSS pixels. */
  setStage(stage) {
    const before = this.stage
    if (
      before.x === stage.x &&
      before.y === stage.y &&
      before.w === stage.w &&
      before.h === stage.h
    )
      return
    this.stage = { ...stage }
    if (this.form) {
      const resized = Math.abs(before.w - stage.w) > 1 || Math.abs(before.h - stage.h) > 1
      if (resized) this.to = this.frameFor(this.form)
      this.to.stage = this.stage
      if (this.u.uT.value >= 1) this.view = { ...this.to }
    }
    this.invalidate()
  }

  /** Colours and light of a space. Everything glides there together with the cubes. */
  setLook(look) {
    const target = {
      base: new Color(look.base),
      ink: new Color(look.ink),
      accent: new Color(look.accent),
      own: (look.own || []).map((value) => new Color(value)),
      key: look.key ?? 2,
      env: look.env ?? 0.9,
      dir: new Vector3(...(look.dir || [0.6, 1, 0.5])).normalize(),
      shadow: look.shadow ?? 0.2,
      rough: look.rough ?? 0.62,
      glow: look.glow ?? 1,
    }
    this.lookFrom = this.lookNow
      ? {
          ...this.lookNow,
          base: this.lookNow.base.clone(),
          ink: this.lookNow.ink.clone(),
          accent: this.lookNow.accent.clone(),
          dir: this.lookNow.dir.clone(),
        }
      : null
    this.lookTo = target
    this.lookT = this.lookFrom && !this.still() ? 0 : 1
    target.own.forEach((color, i) => this.u.uOwn.value[i]?.copy(color))
    if (this.lookT === 1) this.applyLook(1)
    this.wake()
  }
  applyLook(t) {
    const a = this.lookFrom || this.lookTo,
      b = this.lookTo,
      now = (this.lookNow ??= {
        base: new Color(),
        ink: new Color(),
        accent: new Color(),
        dir: new Vector3(),
      })
    now.base.lerpColors(a.base, b.base, t)
    now.ink.lerpColors(a.ink, b.ink, t)
    now.accent.lerpColors(a.accent, b.accent, t)
    now.dir.lerpVectors(a.dir, b.dir, t).normalize()
    for (const name of ['key', 'env', 'shadow', 'rough', 'glow'])
      now[name] = mix(a[name], b[name], t)
    this.u.uBase.value.copy(now.base)
    this.u.uInk.value.copy(now.ink)
    this.u.uAccent.value.copy(now.accent)
    this.u.uGlow.value = now.glow
    this.key.intensity = now.key
    this.scene.environmentIntensity = now.env
    this.material.roughness = now.rough
  }

  /**
   * Puts the matter into a new form. `build(count)` returns the places, `name` tells forms
   * apart: the same name again means the same thing with new data, so only what changed moves.
   */
  setForm(name, build, { motion = {}, instant = false } = {}) {
    const next = build(this.count),
      from = this.mesh.instanceMatrix.array,
      same = this.form?.name === name,
      now = this.still() || instant || !this.form
    this.settle()
    const order = this.match(next, same)
    const { pos, scl, rot } = next
    let farthest = 0
    for (let i = 0; i < next.count; i++) {
      const j = order[i] * 4,
        k = i * 4,
        m = i * 16,
        w = rot[j + 3] < 0 ? -1 : 1
      this.aPos.array[k] = pos[j]
      this.aPos.array[k + 1] = pos[j + 1]
      this.aPos.array[k + 2] = pos[j + 2]
      this.aPos.array[k + 3] = pos[j + 3]
      this.aScl.array[k] = scl[j]
      this.aScl.array[k + 1] = scl[j + 1]
      this.aScl.array[k + 2] = scl[j + 2]
      this.aScl.array[k + 3] = scl[j + 3]
      this.aRot.array[k] = rot[j] * w
      this.aRot.array[k + 1] = rot[j + 1] * w
      this.aRot.array[k + 2] = rot[j + 2] * w
      this.aRot.array[k + 3] = next.group[order[i]]
      const delay = next.delay[order[i]]
      from[m + 12] = delay >= 0 ? delay : from[m + 13]
      farthest = Math.max(farthest, Math.hypot(pos[j], pos[j + 2]))
    }
    this.aPos.needsUpdate = this.aScl.needsUpdate = this.aRot.needsUpdate = true
    this.mesh.instanceMatrix.needsUpdate = true
    this.form = { name, build, motion, ...next, order }
    // cubes that must follow one group between updates remember it in slot order
    this.slots = Float32Array.from(order, (at) => next.group[at])
    this.bounds(this.form)
    this.u.uEase.value = EASE[motion.ease] ?? 0
    this.u.uPath.value.set(
      motion.scatter ?? 0.14,
      motion.lift ?? 0.12,
      motion.swirl ?? 0.35,
      motion.funnel ?? 0,
    )
    this.u.uLive.value.x = LIVE[next.live?.kind] ?? 0
    this.u.uLive.value.y = next.live?.amount ?? 0
    this.u.uCentre.value.set(...this.form.centre)
    this.u.uReach.value = this.form.reach
    this.u.uPickMove.value.set(...(next.pickMove || [0, 1.5, 0]))
    this.floor.position.set(this.form.centre[0], next.floor ?? 0, this.form.centre[2])
    this.floor.visible = LEVELS[this.level].shadow > 0 && next.floor !== undefined
    this.floor.scale.setScalar(this.form.reach * 14)
    this.from = this.view && !now ? { ...this.view } : null
    this.to = this.frameFor(this.form)
    this.t0 = null
    this.duration = motion.ms ?? MORPH_MS
    if (now) {
      this.u.uT.value = 1
      this.view = { ...this.to }
    } else {
      this.u.uT.value = 0
      this.energy = Math.max(this.energy, 1)
    }
    this.wake()
  }

  /** Freezes the journey where it is now, so another one can start from there. */
  settle() {
    const from = this.mesh.instanceMatrix.array,
      t = this.u.uT.value,
      ease = this.u.uEase.value,
      [scatter, lift, swirl, funnel] = this.u.uPath.value.toArray(),
      centre = this.u.uCentre.value,
      reach = this.u.uReach.value,
      A = this.aPos.array,
      S = this.aScl.array,
      R = this.aRot.array
    if (!this.form) return
    for (let i = 0; i < this.count; i++) {
      const m = i * 16,
        k = i * 4,
        p = Math.min(1, Math.max(0, (t - from[m + 12] * STAGGER) / (1 - STAGGER)))
      let e
      if (ease === 1) {
        const q = p - 1
        e = 1 + 2.35 * q * q * q + 1.35 * q * q
      } else if (ease === 2) e = 0.5 - 0.5 * Math.cos(Math.PI * p)
      else if (ease === 3) e = p * p
      else e = smooth(p)
      const c = Math.min(1, Math.max(0, e)),
        bump = 4 * p * (1 - p)
      let x = mix(from[m], A[k], e),
        y = mix(from[m + 1], A[k + 1], e),
        z = mix(from[m + 2], A[k + 2], e)
      if (bump > 0) {
        const far = Math.min(
            Math.hypot(A[k] - from[m], A[k + 1] - from[m + 1], A[k + 2] - from[m + 2]),
            reach * 0.9,
          ),
          h = from[m + 13],
          g = from[m + 14]
        let dx = Math.sin(h * 39.7),
          dy = Math.cos(h * 71.3),
          dz = Math.sin(g * 53.1)
        const len = Math.hypot(dx, dy, dz) || 1
        x += (dx / len) * far * bump * scatter
        y += (dy / len) * far * bump * scatter + far * bump * lift
        z += (dz / len) * far * bump * scatter
        const mx = x - centre.x,
          mz = z - centre.z,
          s = bump * swirl * Math.min(far / reach, 1)
        x += mz * s
        z -= mx * s
        const f = bump * funnel * Math.min(1, far)
        x = mix(x, centre.x, f)
        z = mix(z, centre.z, f)
      }
      from[m] = x
      from[m + 1] = y
      from[m + 2] = z
      from[m + 3] = mix(
        from[m + 3] > 9.5 || A[k + 3] > 9.5 ? (p > 0.5 ? A[k + 3] : from[m + 3]) : from[m + 3],
        A[k + 3],
        from[m + 3] > 9.5 || A[k + 3] > 9.5 ? 0 : p * p * (3 - 2 * p),
      )
      for (let a = 0; a < 3; a++) from[m + 4 + a] = mix(from[m + 4 + a], S[k + a], c)
      from[m + 7] = mix(from[m + 7], S[k + 3], p)
      const w = Math.sqrt(Math.max(0, 1 - R[k] ** 2 - R[k + 1] ** 2 - R[k + 2] ** 2)),
        dot =
          from[m + 8] * R[k] + from[m + 9] * R[k + 1] + from[m + 10] * R[k + 2] + from[m + 11] * w,
        sign = dot < 0 ? -1 : 1
      const q0 = mix(from[m + 8], R[k] * sign, c),
        q1 = mix(from[m + 9], R[k + 1] * sign, c),
        q2 = mix(from[m + 10], R[k + 2] * sign, c),
        q3 = mix(from[m + 11], w * sign, c),
        size = Math.hypot(q0, q1, q2, q3) || 1
      from[m + 8] = q0 / size
      from[m + 9] = q1 / size
      from[m + 10] = q2 / size
      from[m + 11] = q3 / size
    }
  }

  /**
   * Which cube goes where. Between forms, cubes keep their neighbours: both sides are read in
   * the same slanted order, so the matter pours instead of flickering. Inside one form a group
   * (a task, a day) keeps its own cubes.
   */
  match(next, same) {
    const n = next.count,
      order = new Int32Array(n)
    if (!this.form) {
      for (let i = 0; i < n; i++) order[i] = i
      return order
    }
    // a form whose cubes never change places: each one stays itself
    if (same && next.keep && this.form.keep && this.form.order.length === n) return this.form.order
    if (same && this.slots?.length === n) {
      const wanted = new Map()
      for (let i = 0; i < n; i++) {
        const g = next.group[i]
        if (!wanted.has(g)) wanted.set(g, [])
        wanted.get(g).push(i)
      }
      const cursor = new Map(),
        free = []
      order.fill(-1)
      for (let slot = 0; slot < n; slot++) {
        const g = this.slots[slot],
          list = wanted.get(g),
          at = cursor.get(g) || 0
        if (list && at < list.length) {
          order[slot] = list[at]
          cursor.set(g, at + 1)
        } else free.push(slot)
      }
      let f = 0
      for (const [g, list] of wanted)
        for (let at = cursor.get(g) || 0; at < list.length; at++) order[free[f++]] = list[at]
      return order
    }
    const from = this.mesh.instanceMatrix.array,
      key = (x, y, z, i) => x + y * 0.42 + z * 0.16 + (((i * 7919) % 97) / 97) * 2.4
    const slots = Array.from({ length: n }, (_, i) => i)
    const a = slots.map((i) => key(from[i * 16], from[i * 16 + 1], from[i * 16 + 2], i)),
      b = slots.map((i) => key(next.pos[i * 4], next.pos[i * 4 + 1], next.pos[i * 4 + 2], i))
    const left = slots.slice().sort((i, j) => a[i] - a[j]),
      right = slots.slice().sort((i, j) => b[i] - b[j])
    for (let i = 0; i < n; i++) order[left[i]] = right[i]
    return order
  }

  bounds(form) {
    const { pos, scl } = form,
      n = Math.min(form.used, form.count),
      upTo = form.fitTo || n
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity
    for (let i = 0; i < upTo; i++) {
      const k = i * 4,
        hx = scl[k] / 2,
        hy = scl[k + 1] / 2,
        hz = scl[k + 2] / 2
      if (hx <= 0) continue
      x0 = Math.min(x0, pos[k] - hx)
      x1 = Math.max(x1, pos[k] + hx)
      y0 = Math.min(y0, pos[k + 1] - hy)
      y1 = Math.max(y1, pos[k + 1] + hy)
      z0 = Math.min(z0, pos[k + 2] - hz)
      z1 = Math.max(z1, pos[k + 2] + hz)
    }
    form.centre = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]
    form.half = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2]
    let reach = 1
    for (let i = 0; i < n; i++)
      reach = Math.max(
        reach,
        Math.hypot(
          pos[i * 4] - form.centre[0],
          pos[i * 4 + 1] - form.centre[1],
          pos[i * 4 + 2] - form.centre[2],
        ),
      )
    form.reach = reach
  }

  /** The camera that shows a form exactly as big as its stage. */
  frameFor(form) {
    const view = { yaw: 0.6, pitch: 0.4, fov: 24, pad: 1.08, ...form.view },
      forward = [
        Math.sin(view.yaw) * Math.cos(view.pitch),
        Math.sin(view.pitch),
        Math.cos(view.yaw) * Math.cos(view.pitch),
      ],
      right = [Math.cos(view.yaw), 0, -Math.sin(view.yaw)],
      up = [
        forward[1] * right[2] - forward[2] * right[1],
        forward[2] * right[0] - forward[0] * right[2],
        forward[0] * right[1] - forward[1] * right[0],
      ],
      tan = Math.tan((view.fov * Math.PI) / 360),
      // the part of the picture's height and width the stage takes
      shareH = this.stage.h / this.height,
      shareW = this.stage.w / this.height,
      centre = view.at || form.centre,
      { pos, scl, rot } = form,
      upTo = form.fitTo || Math.min(form.used, form.count)
    // a window shows exactly so many units from top to bottom, whatever stands there
    let distance = view.window ? view.window / 2 / (tan * shareH) : 1
    for (let i = 0; i < upTo && !view.window; i++) {
      const k = i * 4
      if (scl[k] <= 0) continue
      const [rx, ry] = spread(rot, scl, k, right, up),
        x = pos[k] - centre[0],
        y = pos[k + 1] - centre[1],
        z = pos[k + 2] - centre[2],
        depth = x * forward[0] + y * forward[1] + z * forward[2],
        side = Math.abs(x * right[0] + y * right[1] + z * right[2]) + rx,
        high = Math.abs(x * up[0] + y * up[1] + z * up[2]) + ry
      // 'wide': fills the stage from side to side, a tall screen may cut its ends
      if (view.fit !== 'wide') distance = Math.max(distance, depth + side / (tan * shareW))
      distance = Math.max(distance, depth + high / (tan * shareH))
    }
    return {
      yaw: view.yaw,
      pitch: view.pitch,
      fov: view.fov,
      distance: distance * view.pad,
      centre: [...centre],
      stage: this.stage,
      sway: view.sway ?? 1,
    }
  }

  applyView(view) {
    const { pointer } = this,
      yaw = view.yaw + pointer.sx * 0.14 * view.sway,
      pitch = Math.min(1.5, Math.max(-1.2, view.pitch - pointer.sy * 0.08 * view.sway)),
      camera = this.camera
    camera.fov = view.fov
    camera.near = Math.max(0.5, view.distance - this.u.uReach.value * 4)
    camera.far = view.distance + this.u.uReach.value * 8
    camera.position.set(
      view.centre[0] + Math.sin(yaw) * Math.cos(pitch) * view.distance,
      view.centre[1] + Math.sin(pitch) * view.distance,
      view.centre[2] + Math.cos(yaw) * Math.cos(pitch) * view.distance,
    )
    camera.lookAt(view.centre[0], view.centre[1], view.centre[2])
    const { x, y, w, h } = view.stage
    camera.aspect = this.width / this.height
    camera.setViewOffset(
      this.width,
      this.height,
      this.width / 2 - (x + w / 2),
      this.height / 2 - (y + h / 2),
      this.width,
      this.height,
    )
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const reach = this.u.uReach.value,
      centre = this.u.uCentre.value,
      dir = this.lookNow?.dir || new Vector3(0.6, 1, 0.5).normalize(),
      shadow = this.key.shadow.camera
    this.key.target.position.copy(centre)
    this.key.target.updateMatrixWorld()
    this.key.position.copy(centre).addScaledVector(dir, reach * 3)
    const size = reach * 1.12
    if (shadow.right !== size) {
      shadow.left = shadow.bottom = -size
      shadow.right = shadow.top = size
      shadow.near = reach * 0.5
      shadow.far = reach * 6
      shadow.updateProjectionMatrix()
    }
  }

  /** The pointer over the page: the matter leans a little and makes way. */
  setPointer(x, y, over = false) {
    const { pointer } = this
    pointer.x = (x / this.width) * 2 - 1
    pointer.y = (y / this.height) * 2 - 1
    pointer.inside = over
    pointer.px = x
    pointer.py = y
    if (this.still()) return
    if (over) this.energy = Math.max(this.energy, 0.8)
    this.wake()
  }
  /** Lifts the cubes of one group: the row under the pointer, the chosen day. */
  highlight(group) {
    const { pick } = this,
      next = group || 0
    if (pick.now === next) return
    if (pick.now) {
      pick.before = pick.now
      pick.fade = pick.amount
    }
    pick.now = next
    pick.amount = 0
    if (this.still()) {
      pick.amount = next ? 1 : 0
      pick.fade = 0
    }
    this.wake()
  }
  stir(amount = 1) {
    if (this.still()) return
    this.energy = Math.max(this.energy, amount)
    this.wake()
  }

  invalidate() {
    this.dirty = true
    this.wake()
  }
  wake() {
    if (this.raf || document.hidden || this.dead) return
    this.last = 0
    this.raf = requestAnimationFrame(this.tick)
  }
  sleep() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  tick(now) {
    this.raf = 0
    if (this.dead || !this.form || !this.lookTo) return
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60,
      real = this.last ? now - this.last : 0
    this.last = now
    let busy = this.step(dt, now)
    this.render()
    if (this.fresh > 0) this.fresh--
    else if (real > 180 && !this.fixed && !this.calm) this.weigh()
    if (real) this.measure(real)
    if (busy || this.dirty) {
      this.dirty = false
      if (busy) this.raf = requestAnimationFrame(this.tick)
      else this.last = 0
    } else this.last = 0
  }

  /** Moves everything on by dt seconds. Returns true while something is still moving. */
  step(dt, now = this.time * 1000) {
    let busy = false
    const { u, pointer, pick } = this
    if (u.uT.value < 1) {
      this.t0 ??= now - dt * 1000
      u.uT.value = Math.min(1, (now - this.t0) / this.duration)
      busy = true
    }
    const t = this.still() ? 1 : smooth(u.uT.value)
    if (this.from && u.uT.value < 1) {
      const a = this.from,
        b = this.to
      this.view = {
        yaw: mix(a.yaw, b.yaw, t),
        pitch: mix(a.pitch, b.pitch, t),
        fov: mix(a.fov, b.fov, t),
        // distances are compared through the lens, or a change of lens would zoom in and out
        distance:
          Math.exp(
            mix(
              Math.log(a.distance * Math.tan((a.fov * Math.PI) / 360)),
              Math.log(b.distance * Math.tan((b.fov * Math.PI) / 360)),
              t,
            ),
          ) / Math.tan((mix(a.fov, b.fov, t) * Math.PI) / 360),
        centre: a.centre.map((v, i) => mix(v, b.centre[i], t)),
        stage: {
          x: mix(a.stage.x, b.stage.x, t),
          y: mix(a.stage.y, b.stage.y, t),
          w: mix(a.stage.w, b.stage.w, t),
          h: mix(a.stage.h, b.stage.h, t),
        },
        sway: mix(a.sway, b.sway, t),
      }
    } else if (this.to) {
      this.view = { ...this.to }
      this.from = null
    }
    if (this.lookT < 1) {
      this.lookT = Math.min(1, this.lookT + (dt * 1000) / MORPH_MS)
      this.applyLook(smooth(this.lookT))
      busy = true
    }
    if (this.energy > 0) {
      this.time += dt
      this.energy *= Math.exp(-dt / 1.9)
      if (this.energy < 0.012) this.energy = 0
      busy = true
    }
    u.uTime.value = this.time
    u.uEnergy.value = this.energy
    const ease = 1 - Math.exp(-dt * 6),
      wantX = this.still() ? 0 : pointer.x,
      wantY = this.still() ? 0 : pointer.y
    pointer.sx += (wantX - pointer.sx) * ease
    pointer.sy += (wantY - pointer.sy) * ease
    if (Math.abs(wantX - pointer.sx) + Math.abs(wantY - pointer.sy) > 0.002) busy = true
    const push = pointer.inside && !this.still() ? 1 : 0
    pointer.push += (push - pointer.push) * ease
    if (Math.abs(push - pointer.push) > 0.004) busy = true
    else pointer.push = push
    u.uPush.value = pointer.push
    const quick = 1 - Math.exp(-dt * 13)
    if (pick.now && pick.amount < 1) {
      pick.amount += (1 - pick.amount) * quick
      if (pick.amount > 0.995) pick.amount = 1
      busy = true
    }
    if (pick.fade > 0) {
      pick.fade -= pick.fade * quick
      if (pick.fade < 0.005) pick.fade = 0
      busy = true
    }
    u.uPick.value.set(pick.now, pick.amount, pick.before, pick.fade)
    return busy
  }

  render() {
    if (!this.view) return
    this.applyView(this.view)
    if (this.pointer.push > 0) {
      const { camera, pointer } = this
      const far = new Vector3(pointer.x, -pointer.y, 0.5).unproject(camera)
      this.u.uRayFrom.value.copy(camera.position)
      this.u.uRayDir.value.copy(far.sub(camera.position).normalize())
    }
    this.floor.material.opacity = this.lookNow.shadow
    this.renderer.shadowMap.needsUpdate = true
    this.renderer.render(this.scene, this.camera)
    this.drawn = (this.drawn || 0) + 1
  }

  /**
   * A long gap between frames is either the page thinking or the scene itself. One more frame,
   * waited for to its end, tells which; a scene this heavy goes straight to the lightest one,
   * and if even that is heavy it stops moving.
   */
  weigh() {
    const gl = this.renderer.getContext(),
      from = performance.now()
    this.render()
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    if (performance.now() - from < 110) return (this.heavy = 0)
    if (++this.heavy < 2) return
    this.heavy = 0
    if (this.level > 0) this.setLevel(0)
    else this.rest()
  }
  /** Too slow even for the lightest scene: from now on every change is shown at once, still. */
  rest() {
    this.calm = true
    this.energy = 0
    this.u.uT.value = 1
    this.onLevel?.(-1)
  }

  /** Counts frames while something moves and steps the cost down when they come too slowly. */
  measure(ms) {
    // a long gap is the page thinking, not the scene being slow
    if (ms > 400) return
    const list = this.frames
    list.push(ms)
    if (list.length > 40) list.shift()
    const mean = list.reduce((sum, value) => sum + value, 0) / list.length
    this.fps = Math.round(1000 / mean)
    if (this.fixed || this.calm || list.length < 24) return
    // below about 40 a second for this long: take a step down
    if (mean > (this.level > 0 ? 25 : 70)) this.slow += ms
    else this.slow = 0
    if (this.level === 0) {
      if (this.slow > 1600) this.rest()
    } else if (this.slow > 700) {
      this.slow = 0
      this.setLevel(mean > 60 ? Math.max(0, this.level - 2) : this.level - 1)
    }
  }
  setLevel(level) {
    if (level === this.level || !LEVELS[level]) return
    const { form } = this
    this.level = level
    this.frames = []
    this.fresh = 3
    this.makeMesh()
    if (form) this.setForm(form.name, form.build, { motion: form.motion, instant: true })
    this.onLevel?.(level)
  }

  /** Draws the scene as it will be `ms` after now: films and tests step the clock by hand. */
  film(ms) {
    this.sleep()
    this.clock = (this.clock ?? performance.now()) + ms
    this.step(ms / 1000, this.clock)
    this.render()
  }

  dispose() {
    this.dead = true
    this.sleep()
    document.removeEventListener('visibilitychange', this.onHide)
    this.mesh.geometry.dispose()
    this.mesh.dispose()
    this.material.dispose()
    this.depth.dispose()
    this.floor.geometry.dispose()
    this.floor.material.dispose()
    this.env.dispose()
    this.renderer.dispose()
  }
}
