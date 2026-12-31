// The hero: a drawn figure (flat colours, painted folds, an outline made of the turned-out hull)
// with a procedural gait. Feet stay where they step, the hair is on a spring, the eyes blink.
// He can also sit: `hero.sit` says how high the seat is, where the feet and the hands go.
import * as THREE from 'three'
import { SUN, SUN_HARD, sunUniforms } from './sun.js'
const V = THREE.Vector3,
  Q = THREE.Quaternion,
  X = new V(1, 0, 0),
  Y = new V(0, 1, 0),
  Z = new V(0, 0, 1),
  K = 0.0015155
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  ss = (a, b, x) => {
    x = cl((x - a) / (b - a))
    return x * x * (3 - 2 * x)
  },
  mix = (a, b, t) => a + (b - a) * t
const lin = (h) => new THREE.Color(h),
  rat = (a, b) => {
    const p = lin(a),
      q = lin(b)
    return new V(q.r / p.r, q.g / p.g, q.b / p.b)
  }
const FOLD = {
  skin: rat('#fad9c1', '#d3a18c'),
  shirt: rat('#f3f0ec', '#cbc4c1'),
  pants: rat('#313134', '#1b1b1d'),
  hair: rat('#65564d', '#4a3c37'),
  hairb: rat('#65564d', '#4a3c37'),
  paint: new V(1, 1, 1),
}
const E = new THREE.Euler(),
  turn = (x, y, z) => new Q().setFromEuler(E.set(x, y, z, 'YXZ'))
/** The rotation that takes a bone from its rest direction a-b to the direction c-e. */
const along = (a, b, c, e, rest) =>
  new Q()
    .setFromUnitVectors(b.clone().sub(a).normalize(), e.clone().sub(c).normalize())
    .multiply(rest)
/** Two bones from `from` to `to`: moves `to` within reach and returns the joint between them. */
function bend(from, to, l1, l2, pole) {
  const line = to.clone().sub(from),
    most = (l1 + l2) * 0.9985
  let d = line.length()
  if (d > most) {
    line.multiplyScalar(most / d)
    d = most
    to.copy(from).add(line)
  }
  const u = line.clone().normalize(),
    c = cl((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)
  pole.addScaledVector(u, -pole.dot(u)).normalize()
  return from
    .clone()
    .addScaledVector(u, l1 * c)
    .addScaledVector(pole, l1 * Math.sqrt(1 - c * c))
}
export class Hero {
  constructor(gltf, folds, sun = sunUniforms()) {
    this.root = new THREE.Group()
    this.body = gltf.scene
    this.root.add(this.body)
    const U = (this.U = {
      uL: { value: new V(-0.35, 0.62, 0.72).normalize() },
      uC: { value: new THREE.Color(1, 1, 1) },
      uS: { value: new THREE.Color(1, 1, 1) },
      tF: { value: folds },
      uW: { value: new V() },
      uK: { value: 1 },
      uA: { value: 1 },
      uSun: { value: new V(0.62, 0.36, 0.14) },
      ...sun,
    })
    folds.colorSpace = THREE.NoColorSpace
    folds.flipY = false
    this.B = {}
    this.meshes = []
    const list = []
    gltf.scene.updateMatrixWorld(true)
    gltf.scene.traverse((o) => {
      if (o.isBone) this.B[o.name] = o
      if (o.isMesh) list.push(o)
    })
    for (const o of list) {
      const g = o.geometry,
        n = (o.material.name || '').replace('s_', '')
      for (const [a, b] of [
        ['uv', 'sT'],
        ['uv1', 'sA'],
        ['uv2', 'sB'],
        ['uv3', 'sC'],
      ])
        if (g.attributes[a]) {
          g.setAttribute(b, g.attributes[a])
          g.deleteAttribute(a)
        }
      o.material = this.fill(n)
      o.frustumCulled = false
      o.renderOrder = 0
      this.meshes.push(o)
      if (n !== 'paint') {
        const l = new THREE.SkinnedMesh(g, this.line())
        l.bind(o.skeleton, o.bindMatrix)
        l.morphTargetInfluences = o.morphTargetInfluences
        l.morphTargetDictionary = o.morphTargetDictionary
        l.frustumCulled = false
        o.parent.add(l)
        l.position.copy(o.position)
        l.quaternion.copy(o.quaternion)
        l.scale.copy(o.scale)
      }
    }
    this.rl = {}
    this.rw = {}
    this.rp = {}
    const w = this.body.getWorldQuaternion(new Q()).invert(),
      im = new THREE.Matrix4().copy(this.body.matrixWorld).invert()
    for (const n in this.B) {
      const b = this.B[n]
      this.rl[n] = b.quaternion.clone()
      this.rw[n] = b.getWorldQuaternion(new Q()).premultiply(w)
      this.rp[n] = b.getWorldPosition(new V()).applyMatrix4(im)
    }
    this.hip0 = this.B.Hips.position.clone()
    this.par = this.B.Hips.parent.getWorldQuaternion(new Q()).premultiply(w)
    this.ph = 0
    this.w = 0
    this.t = 0
    this.yaw = 0
    this.bl = 2
    this.sw = new V()
    this.sv = new V()
    this.lv = new V()
    this.hy = 0
    this.hp = 0
    this.look = null
    this.v = 0
    this.sit = null
  }
  fill(n) {
    const m = new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: n === 'shirt' || n === 'pants' ? THREE.DoubleSide : THREE.FrontSide,
        toneMapped: false,
      }),
      U = this.U,
      f = { value: FOLD[n] }
    if (n === 'paint') m.side = THREE.DoubleSide
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U, { uF: f })
      s.vertexShader =
        'attribute vec2 sT,sA,sB,sC;varying vec2 vT;varying vec4 vS;varying vec3 vN;varying vec3 vSun;uniform vec3 uW;uniform mat4 sunM;uniform vec3 sunDir;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nmvPosition.xyz+=mat3(viewMatrix)*uW*(1.-sB.y);gl_Position=projectionMatrix*mvPosition;\nvT=sT;vS=vec4(sA.x,sB.x,sC.x,0.);vN=mat3(modelMatrix)*objectNormal;vSun=(sunM*(modelMatrix*vec4(transformed,1.)+vec4(normalize(vN)*.006+sunDir*.016,0.))).xyz;',
        )
      s.fragmentShader =
        SUN +
        SUN_HARD +
        'uniform sampler2D tF;uniform vec3 uL,uF,uC,uS,uSun;varying vec2 vT;varying vec4 vS;varying vec3 vN;varying vec3 vSun;\n' +
        s.fragmentShader.replace(
          '#include <color_fragment>',
          `
        vec3 bc=vColor.rgb;vec2 tx=texture2D(tF,vT).rg*vS.x;float aw=max(fwidth(tx.r),.02);
        float sh=max(smoothstep(.48,.54,vS.y),smoothstep(.5-aw,.5+aw,tx.r));vec3 nn=normalize(vN)*(gl_FrontFacing?1.:-1.);
        float nl=dot(nn,uL),fw=max(fwidth(nl),.01);sh=max(sh,vS.z*(1.-smoothstep(-.12-fw,-.12+fw,nl)));if(!gl_FrontFacing&&vS.z>.5)sh=1.;
        diffuseColor.rgb=bc*mix(uC,uF*uS,sh);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.07,.07)*uC,smoothstep(.35,.6,tx.g)*.8);
        if(sunK>0.){float sn=dot(nn,sunDir),se=max(fwidth(sn),.01);if(sn>-.02)diffuseColor.rgb+=bc*uSun*(sunK*sunHard(vSun)*smoothstep(.04-se,.04+se,sn)*(1.-.6*sh));}`,
        )
    }
    m.customProgramCacheKey = () => 'hero-fill'
    return m
  }
  line() {
    const m = new THREE.MeshBasicMaterial({
        color: 0x2a1b1c,
        side: THREE.BackSide,
        toneMapped: false,
      }),
      U = this.U
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U)
      s.vertexShader =
        'attribute vec2 sA,sB;uniform vec3 uW;uniform float uK;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          'vec4 mvPosition=modelViewMatrix*vec4(transformed,1.);mvPosition.xyz+=mat3(viewMatrix)*uW*(1.-sB.y);mvPosition.xyz+=normalize(normalMatrix*objectNormal)*(1.-sA.y)*clamp(-mvPosition.z*.00125*uK,.0011,.0060);gl_Position=projectionMatrix*mvPosition;',
        )
      s.fragmentShader =
        'uniform vec3 uC;\n' +
        s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb*=uC;')
    }
    m.customProgramCacheKey = () => 'hero-line'
    return m
  }
  setLight(c, s, d) {
    this.U.uC.value.copy(c)
    this.U.uS.value.copy(s || c)
    if (d) this.U.uL.value.copy(d)
  }
  rot(n, q) {
    const r = this.rw[n]
    this.B[n].quaternion.copy(this.rl[n]).multiply(r.clone().invert()).multiply(q).multiply(r)
  }
  /** One step of time. `v` is the speed over the floor in m/s; `this.look` is a point to look at. */
  update(dt, v) {
    this.t += dt
    this.v = v
    const mv = v > 0.05 ? 1 : 0
    this.w += (mv - this.w) * Math.min(1, dt * (mv ? 8 : 6))
    const w = this.w < 0.002 ? 0 : this.w,
      sp = Math.max(0.35, this.v),
      run = ss(1.35, 2.2, sp)
    const T = mix(1.04, 0.8, cl((sp - 0.8) / 1.2)),
      duty = mix(0.61, 0.5, run)
    if (mv || w > 0.02) this.ph = (this.ph + dt / T) % 1
    else this.ph = 0
    const P = this.ph,
      tau = Math.PI * 2,
      c1 = Math.cos(P * tau),
      s1 = Math.sin(P * tau),
      c2 = Math.cos(P * tau * 2),
      br = Math.sin(this.t * 1.7),
      sway = Math.sin(this.t * 0.55),
      q = turn,
      sit = this.sit,
      k = sit?.k ?? 0,
      // on the way down the body leans forward, or he would fall on the chair
      lean = k ? sit.lean * k + 0.42 * Math.sin(Math.PI * Math.min(1, k)) * (1 - 0.35 * k) : 0
    // the hips are lowest when both feet stand, and sway to the standing leg; at P=0 the left leg is ahead
    const hp = new V(
        w * 0.013 * Math.sin((P - 0.05) * tau) + (1 - w) * 0.004 * sway,
        w * (-0.02 - 0.014 * Math.cos((P - 0.04) * tau * 2)) + (1 - w) * (0.0015 * br - 0.0025),
        0,
      ),
      hq = q(w * (0.03 + 0.05 * run), -w * 0.1 * c1, w * 0.045 * Math.sin((P - 0.03) * tau))
    if (k) {
      const down = ss(0.08, 1, k),
        back = ss(0, 0.85, k)
      hp.x *= 1 - k
      hp.y = mix(hp.y, sit.y - this.rp.LegUL.y + 0.0012 * br, down)
      hp.z = sit.z * back
      hq.slerp(q(lean * 0.35 - 0.1 * k, 0, 0), Math.min(1, k * 2))
    }
    const ip = this.par.clone().invert()
    this.B.Hips.position.copy(this.hip0).add(hp.clone().applyQuaternion(ip))
    this.rot('Hips', hq)
    const spine = q(
        w * 0.02 + (1 - w) * 0.006 * br + lean * 0.35,
        w * 0.09 * c1,
        -w * 0.035 * Math.sin((P - 0.03) * tau),
      ),
      chest = q(
        w * 0.015 + (1 - w) * 0.01 * br + lean * 0.3,
        w * 0.1 * c1,
        -w * 0.02 * Math.sin((P - 0.03) * tau),
      )
    this.rot('Spine', spine)
    this.rot('Chest', chest)
    // the head turns to what the hero looks at
    let ty = 0,
      tp = 0
    if (this.look) {
      const h = this.B.Head.getWorldPosition(new V()),
        d = this.look.clone().sub(h),
        a = Math.atan2(d.x, d.z) - this.root.rotation.y
      ty = Math.atan2(Math.sin(a), Math.cos(a))
      tp = -Math.atan2(d.y, Math.hypot(d.x, d.z))
      if (Math.abs(ty) > 1.75) ((ty = 0), (tp = 0))
      ty = cl(ty, -0.75, 0.75)
      tp = cl(tp, -0.35, 0.35)
    }
    const hr = Math.min(1, dt * 4.5)
    this.hy += (ty * (1 - 0.5 * w) - this.hy) * hr
    this.hp += (tp - this.hp) * hr
    this.rot('Neck', q(this.hp * 0.4 - w * 0.02 - lean * 0.4, this.hy * 0.4 - w * 0.05 * c1, 0))
    this.rot(
      'Head',
      q(
        this.hp * 0.6 -
          w * 0.02 +
          w * 0.012 * c2 +
          (1 - w) * 0.008 * Math.sin(this.t * 1.7 + 0.8) -
          lean * 0.4,
        this.hy * 0.6 - w * 0.05 * c1,
        (1 - w) * 0.012 * sway,
      ),
    )
    // arms
    for (const [s, n, f] of [
      [1, 'L', -1],
      [-1, 'R', 1],
    ]) {
      const a = f * Math.cos((P - 0.02) * tau),
        A = mix(0.36, 0.55, run) * cl(sp / 1.15, 0.5, 1.25),
        e = mix(0.16, 0.75, run) + 0.22 * Math.max(0, a) * w
      this.rot(
        'ArmU' + n,
        q(
          -w * (A * a + 0.02) + (1 - w) * (0.012 * br),
          w * s * -0.06,
          s * (w * 0.02 + (1 - w) * (0.012 + 0.006 * br)),
        ),
      )
      this.rot('ArmL' + n, q(-w * e - (1 - w) * (0.04 + 0.01 * br), 0, 0))
      this.rot('Hand' + n, q(-w * 0.08 * a, 0, -s * 0.03 * w))
    }
    if (k && sit.reach) this.reach(hq, hp, spine, chest)
    // legs: the foot is planted on the floor, two bones solve the knee
    const hW = hq.clone().multiply(this.rw.Hips),
      hP = this.rp.Hips.clone().add(hp)
    for (const [s, n, o] of [
      [1, 'L', 0],
      [-1, 'R', 0.5],
    ]) {
      const p = (P + o) % 1,
        L = (sp * T * duty) / 2,
        A0 = this.rp['LegL' + n].clone(),
        ank = this.rp['Foot' + n].clone()
      let z,
        y = 0,
        pit
      if (p < duty) {
        const u = p / duty
        z = mix(L, -L, u)
        pit = -0.3 * (1 - ss(0, 0.16, u)) + (u > 0.55 ? 0.78 * Math.pow((u - 0.55) / 0.45, 1.7) : 0)
      } else {
        const u = (p - duty) / (1 - duty),
          k = u * u * (3 - 2 * u)
        z = mix(-L, L, mix(u, k, 0.75)) + 0.02 * Math.sin(u * Math.PI)
        y = mix(0.055, 0.1, run) * Math.sin(Math.PI * Math.pow(u, 0.8))
        pit = mix(0.78, -0.3, ss(0, 0.72, u))
      }
      z *= w
      y *= w
      pit *= w
      // the root goes back to the seat and the feet go forward by the same way: they stay in place
      if (k) pit = mix(pit, sit.toe, ss(0.5, 1, k))
      const hgt = ank.y,
        ball = 0.118,
        heel = 0.055,
        yaw = s * 0.29,
        fz = Math.cos(yaw),
        fx = Math.sin(yaw)
      // the foot rolls over the toe or the heel
      let az = 0,
        ay = 0
      if (pit > 0) {
        az = ball - (ball * Math.cos(pit) - hgt * Math.sin(pit))
        ay = ball * Math.sin(pit) + hgt * Math.cos(pit) - hgt
      } else {
        const b = -pit
        az = -(heel - (heel * Math.cos(b) - hgt * Math.sin(b)))
        ay = heel * Math.sin(b) + hgt * Math.cos(b) - hgt
      }
      const T3 = ank
          .clone()
          .add(
            new V(
              -s * w * 0.018 + (k ? (sit.across ?? 0) * k : 0),
              y + ay,
              z + az + (k ? sit.feet * k : 0),
            ),
          ),
        H = this.rp['LegU' + n].clone().sub(this.rp.Hips).applyQuaternion(hq).add(hP),
        l1 = A0.distanceTo(this.rp['LegU' + n]),
        l2 = ank.distanceTo(A0)
      const Kn = bend(H, T3, l1, l2, new V(s * 0.16, 0.7 * k, 1))
      const qU = along(this.rp['LegU' + n], A0, H, Kn, this.rw['LegU' + n]),
        qL = along(A0, ank, Kn, T3, this.rw['LegL' + n]),
        ax = new V(fz, 0, -fx),
        qF = new Q().setFromAxisAngle(ax, pit).multiply(this.rw['Foot' + n])
      this.B['LegU' + n].quaternion.copy(hW.clone().invert().multiply(qU))
      this.B['LegL' + n].quaternion.copy(qU.clone().invert().multiply(qL))
      this.B['Foot' + n].quaternion.copy(qL.clone().invert().multiply(qF))
    }
    this.finish(dt, ty)
  }
  /** Hands go to the points `sit.hands` (the wrists, in the room), as far as `sit.reach` says. */
  reach(hq, hp, spine, chest) {
    const { rp, rw, sit } = this,
      root = this.root.rotation.y,
      up = hq.clone().multiply(spine),
      all = up.clone().multiply(chest),
      at = rp.Hips.clone().add(hp)
    at.add(rp.Spine.clone().sub(rp.Hips).applyQuaternion(hq))
    at.add(rp.Chest.clone().sub(rp.Spine).applyQuaternion(up))
    const chestTurn = all.clone().multiply(rw.Chest).invert()
    for (const [s, n, i] of [
      [1, 'L', 0],
      [-1, 'R', 1],
    ]) {
      const goal = sit.hands[i].clone().sub(this.root.position).applyAxisAngle(Y, -root)
      const tap = sit.typing ? Math.max(0, Math.sin(this.t * (9.5 + i * 1.7) + i * 2.1)) : 0
      goal.y += 0.006 * tap * Math.max(0, Math.sin(this.t * 1.3 + i))
      const shoulder = at.clone().add(rp['ArmU' + n].clone().sub(rp.Chest).applyQuaternion(all)),
        elbow = bend(
          shoulder,
          goal,
          rp['ArmL' + n].distanceTo(rp['ArmU' + n]),
          rp['Hand' + n].distanceTo(rp['ArmL' + n]),
          new V(s * 0.55, -1, -0.45),
        )
      const upper = along(rp['ArmU' + n], rp['ArmL' + n], shoulder, elbow, rw['ArmU' + n]),
        axis = goal.clone().sub(elbow).normalize(),
        lower = along(rp['ArmL' + n], rp['Hand' + n], elbow, goal, rw['ArmL' + n]).premultiply(
          new Q().setFromAxisAngle(axis, s * 0.55),
        ),
        // palms down, fingers forward
        hand = new Q()
          .setFromAxisAngle(Z, s * 1.35)
          .multiply(new Q().setFromAxisAngle(X, -1.42 + 0.1 * tap))
          .premultiply(new Q().setFromAxisAngle(Y, -s * 0.22))
          .multiply(rw['Hand' + n])
      for (const [bone, turned] of [
        ['ArmU', chestTurn.clone().multiply(upper)],
        ['ArmL', upper.clone().invert().multiply(lower)],
        ['Hand', lower.clone().invert().multiply(hand)],
      ])
        this.B[bone + n].quaternion.slerp(turned, sit.reach)
    }
  }
  finish(dt, ty) {
    // hair on a spring
    const hd = this.B.Head.getWorldPosition(new V())
    if (this.ph0) {
      const vel = hd.clone().sub(this.ph0).divideScalar(Math.max(dt, 1e-3))
      vel.clampLength(0, 3)
      const acc = vel.clone().multiplyScalar(-0.01)
      this.sv.addScaledVector(acc.sub(this.sw), dt * 150).multiplyScalar(Math.exp(-dt * 9))
      this.sw.addScaledVector(this.sv, dt).clampLength(0, 0.022)
      this.U.uW.value.copy(this.sw)
    }
    this.ph0 = hd
    // blinking
    this.bl -= dt
    if (this.bl < -0.17) this.bl = 1.6 + Math.random() * 3.6
    const b = this.bl < 0 ? Math.sin(Math.min(1, -this.bl / 0.17) * Math.PI) : 0
    for (const m of this.meshes) {
      const D = m.morphTargetDictionary
      if (!D) continue
      const I = m.morphTargetInfluences
      if ('BlinkL' in D) I[D.BlinkL] = I[D.BlinkR] = b
      if ('LookXp' in D) {
        const e = cl(ty * 0.9 - this.hy * 0.6, -1, 1)
        I[D.LookXp] = Math.max(0, e)
        I[D.LookXn] = Math.max(0, -e)
      }
      if ('Smile' in D) I[D.Smile] = 0.25
    }
  }
}
