// A 3D room to look at and to walk around in. Knows nothing about React: the page gives a canvas and
// an opened pack (components/room/pack.mjs) and gets a small set of controls back.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { at, gltf, loadRoom, reflections, texture } from './baked.js'
import { Hero } from './hero.js'
import { Mirror } from './mirror.js'
import { Player } from './player.js'

const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const DAY = { back: new THREE.Color(0x17181b), exposure: 1.36, sky: new THREE.Color(0xf2f7ff) }
const NIGHT = { back: new THREE.Color(0x08080c), exposure: 1.45, sky: new THREE.Color(0x0b1226) }
const PHOTO_FOV = 53.3

/**
 * `motion: false` makes the camera jump instead of flying between the views.
 * `onView(key)` tells when the view changes by itself (a walking key pressed in the overview).
 */
export async function createRoom({ canvas, pack, motion = true, onView, onProgress }) {
  const { meta } = pack,
    { w: W, l: L, h: H } = meta.size
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.autoClear = false
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(PHOTO_FOV, 1, 0.02, 60),
    uniforms = { mixv: { value: 0 }, spec: { value: 1 }, amb: { value: 0.16 } },
    back = DAY.back.clone(),
    stop = new AbortController(),
    on = (target, type, listener, options) =>
      target.addEventListener(type, listener, { signal: stop.signal, ...options })

  const env = await reflections(renderer, pack)
  scene.environment = env.day
  onProgress?.(0.3)
  const { scene: room, groups, spins, sky, glass } = await loadRoom(renderer, pack, uniforms)
  scene.add(room, ...spins)
  onProgress?.(0.8)
  const folds = await texture(pack.file('folds'))
  folds.generateMipmaps = true
  folds.minFilter = THREE.LinearMipmapLinearFilter
  folds.anisotropy = 8
  const hero = new Hero(await gltf(pack.file('hero')), folds),
    player = new Player(scene, hero, pack.file('nav'), meta),
    mirror = glass && new Mirror(glass, scene, renderer)
  onProgress?.(0.95)

  // ---- walls hide when the camera looks from behind them, like in a doll's house
  const walls = []
  const wall = (name, hidden) =>
    walls.push({
      hidden,
      meshes: Object.entries(groups)
        .filter(([key]) => name.test(key))
        .flatMap(([, meshes]) => meshes),
    })
  const outside = (c) => c.y > H || c.x < 0 || c.x > W || -c.z < -1.8 || -c.z > L + 0.3
  wall(/_L$/, (c) => c.x < -0.01)
  wall(/_R$/, (c) => c.x > W + 0.02)
  wall(/_D$/, (c) => -c.z < -0.02)
  wall(/_W$/, (c) => -c.z > L + 0.02)
  wall(/_ceil$/, (c) => c.y > H - 0.02)
  wall(/_B$/, outside)
  wall(/^fx_W$/, () => false)
  for (const mesh of groups.fx_W ?? [])
    if (mesh.material.name === 'sky') walls.push({ hidden: outside, meshes: [mesh], sky: true })
  if (sky && meta.sky) {
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(...meta.sky.size), sky)
    sheet.position.copy(at(...meta.sky.at))
    scene.add(sheet)
    walls.push({ hidden: (c) => !outside(c) || -c.z > L, meshes: [sheet], sky: true })
  }

  // ---- views
  const orbit = new OrbitControls(camera, canvas)
  Object.assign(orbit, {
    enableDamping: true,
    dampingFactor: 0.07,
    minDistance: 0.6,
    maxDistance: 11,
    maxPolarAngle: 1.75,
  })
  const turn = (from, to) =>
    new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(from, to, new THREE.Vector3(0, 1, 0)),
    )
  const playFov = () => (innerWidth / innerHeight < 0.8 ? 74 : 64)
  // a photo's field of view is widened on narrow screens
  const fit = (fov) => {
    const aspect = innerWidth / innerHeight
    if (aspect >= 1.15) return fov
    const wide = Math.tan((fov * Math.PI) / 360) * Math.min(1.75, 1.15 / aspect)
    return Math.min(92, (2 * Math.atan(wide) * 180) / Math.PI)
  }
  const VIEWS = {
    overview() {
      const { target, offset, fov } = meta.overview,
        look = at(...target)
      const p = look.clone().add(at(...offset).multiplyScalar(innerWidth < innerHeight ? 1.55 : 1))
      return { p, q: turn(p, look), fov, look }
    },
    play() {
      player.camera(0)
      return { p: player.eye.clone(), q: player.q.clone(), fov: playFov() }
    },
  }
  for (const view of meta.views)
    VIEWS[view.key] = () => {
      if (view.photo) {
        const { p, r, d, f } = view.photo,
          basis = new THREE.Matrix4().makeBasis(at(...r), at(...d).negate(), at(...f).negate())
        return {
          p: at(...p),
          q: new THREE.Quaternion().setFromRotationMatrix(basis),
          fov: PHOTO_FOV,
        }
      }
      const p = at(...view.at)
      return { p, q: turn(p, at(...view.look)), fov: view.fov }
    }

  let mode = 'fly', // fly: between two views, orbit: around the room, look: from a point, play: the game
    view = '',
    fly = null,
    fade = 0,
    baseFov = PHOTO_FOV,
    played = false
  const euler = new THREE.Euler(0, 0, 0, 'YXZ'),
    head = { yaw: 0, pitch: 0, roll: 0 }
  const playing = () => view === 'play'

  function setView(key, now = !motion) {
    clearTimeout(fade)
    canvas.style.opacity = 1
    if (key === 'play' && view !== 'play') {
      if (played) player.cy = player.yaw + Math.PI
      else {
        player.cy = meta.start[3] ?? 0
        player.cp = -0.14
      }
      played = true
      player.face = 1
    }
    if (key !== 'play' && document.pointerLockElement === canvas) document.exitPointerLock()
    view = key
    const to = VIEWS[key]()
    // a sharp turn would only smear: cross-fade instead
    if (!now && camera.quaternion.angleTo(to.q) > 1.6) {
      canvas.style.opacity = 0
      mode = 'fly'
      fly = null
      orbit.enabled = false
      fade = setTimeout(() => setView(key, true), 240)
      return
    }
    mode = 'fly'
    orbit.enabled = false
    baseFov = to.fov
    fly = {
      from: { p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov },
      to,
      t: now ? 1 : 0,
    }
    if (now) flight(0)
  }
  function flight(dt) {
    if (!fly) return
    const { from, to } = fly
    fly.t = Math.min(1, fly.t + dt / 1.25)
    if (playing()) {
      player.camera(dt)
      to.p.copy(player.eye)
      to.q.copy(player.q)
    }
    const k = ease(fly.t),
      fov = view === 'overview' || playing() ? to.fov : fit(to.fov)
    camera.position.lerpVectors(from.p, to.p, k)
    camera.quaternion.slerpQuaternions(from.q, to.q, k)
    camera.fov = from.fov + (fov - from.fov) * k
    camera.updateProjectionMatrix()
    if (fly.t < 1) return
    fly = null
    if (view === 'overview') {
      mode = 'orbit'
      orbit.target.copy(to.look)
      orbit.enabled = true
      orbit.update()
    } else if (playing()) mode = 'play'
    else {
      mode = 'look'
      euler.setFromQuaternion(camera.quaternion)
      Object.assign(head, { yaw: euler.y, pitch: euler.x, roll: euler.z })
    }
  }

  // ---- controls
  const keys = {}
  const typing = (event) => event.target.closest?.('input, textarea, select, [contenteditable]')
  const changeEye = () => {
    player.first = !player.first
    if (!player.first) player.dist = Math.max(player.dist, 1.5)
  }
  on(window, 'keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || typing(event)) return
    keys[event.code] = 1
    if (!playing()) {
      if (/^(Key[WASD]|Arrow)/.test(event.code)) {
        setView('play')
        onView?.('play')
      }
      return
    }
    if (event.code === 'KeyV' && !event.repeat) changeEye()
    if (event.code.startsWith('Arrow')) event.preventDefault()
  })
  on(window, 'keyup', (event) => (keys[event.code] = 0))
  on(window, 'blur', () => Object.keys(keys).forEach((code) => (keys[code] = 0)))

  const locked = () => document.pointerLockElement === canvas,
    pointers = new Map()
  let pinch = 0
  const zoom = (by) => {
    camera.fov = clamp(camera.fov + by, 16, 88)
    camera.updateProjectionMatrix()
  }
  on(canvas, 'click', (event) => {
    if (mode !== 'play' || event.pointerType === 'touch' || locked()) return
    // refused lock is fine: dragging works too
    canvas.requestPointerLock?.()?.catch?.(() => {})
  })
  on(window, 'mousemove', (event) => {
    if (locked() && mode === 'play') player.look(event.movementX * 0.0024, event.movementY * 0.0024)
  })
  on(canvas, 'pointerdown', (event) => {
    if ((mode !== 'look' && !playing()) || locked()) return
    pointers.set(event.pointerId, [event.clientX, event.clientY])
    canvas.setPointerCapture(event.pointerId)
    pinch = 0
  })
  on(canvas, 'pointermove', (event) => {
    const old = pointers.get(event.pointerId)
    if (!old || (mode !== 'look' && !playing())) return
    const dx = event.clientX - old[0],
      dy = event.clientY - old[1]
    pointers.set(event.pointerId, [event.clientX, event.clientY])
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()],
        apart = Math.hypot(a[0] - b[0], a[1] - b[1])
      if (pinch && playing()) player.zoom((pinch - apart) * 0.008)
      else if (pinch) zoom((pinch - apart) * 0.12)
      pinch = apart
    } else if (playing()) player.look(dx * 0.0052, dy * 0.0052)
    else {
      const k = ((camera.fov / innerHeight) * Math.PI) / 180
      head.yaw += dx * k
      head.pitch = clamp(head.pitch + dy * k, -1.45, 1.45)
      head.roll *= 0.9
    }
  })
  for (const type of ['pointerup', 'pointercancel'])
    on(canvas, type, (event) => {
      pointers.delete(event.pointerId)
      pinch = 0
    })
  on(
    canvas,
    'wheel',
    (event) => {
      if (mode === 'orbit') return
      event.preventDefault()
      if (playing()) player.zoom(event.deltaY * 0.0016)
      else zoom(event.deltaY * 0.03)
    },
    { passive: false },
  )

  // ---- light
  let night = 0,
    nightTo = 0
  function light(dt) {
    night += (nightTo - night) * (motion ? Math.min(1, dt * 3.2) : 1)
    if (Math.abs(nightTo - night) < 0.002) night = nightTo
    uniforms.mixv.value = night
    uniforms.spec.value = 0.25 + 0.75 * Math.abs(night * 2 - 1)
    // seen from outside, the dark corners of a doll's house need a little light
    const dark = view === 'overview' ? 0.16 - 0.11 * night : 0.004
    uniforms.amb.value += (dark - uniforms.amb.value) * Math.min(1, dt * 4)
    scene.environment = night > 0.5 ? env.night : env.day
    renderer.toneMappingExposure = DAY.exposure + (NIGHT.exposure - DAY.exposure) * night
    back.lerpColors(DAY.back, NIGHT.back, night)
    renderer.setClearColor(back, 1)
    mirror?.bg.material.uniforms.c.value.copy(back)
    sky?.emissive.lerpColors(DAY.sky, NIGHT.sky, night)
    player.k = night
  }

  // ---- frames
  const show = () => {
    for (const { meshes, hidden, sky: far } of walls) {
      const passing =
        !far && fly && ((fly.t < 0.8 && hidden(fly.from.p)) || (fly.t > 0.2 && hidden(fly.to.p)))
      const visible = !hidden(camera.position) && !passing
      for (const mesh of meshes) mesh.visible = visible
    }
    hero.body.visible = !(mode === 'play' && player.hide)
  }
  // the mirror always sees the whole room and the hero, even when he looks with his own eyes
  const showAll = () => {
    for (const { meshes } of walls) for (const mesh of meshes) mesh.visible = true
    hero.body.visible = true
  }
  function frame(dt) {
    light(dt)
    for (const axis of spins) axis.rotation.x -= dt * 17
    player.key = keys
    if (!playing()) {
      player.gaze = camera.position
      player.eye.copy(camera.position)
    }
    player.update(dt, playing())
    if (mode === 'fly') flight(dt)
    else if (mode === 'orbit') orbit.update()
    else if (mode === 'play') {
      player.camera(dt)
      camera.position.copy(player.eye)
      camera.quaternion.copy(player.q)
    } else camera.quaternion.setFromEuler(euler.set(head.pitch, head.yaw, head.roll))
    if (mirror) mirror.draw(renderer, scene, camera, showAll, show)
    else {
      renderer.clear()
      show()
      renderer.render(scene, camera)
    }
  }
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    if (mode === 'look') camera.fov = fit(baseFov)
    if (mode === 'play') camera.fov = playFov()
    camera.updateProjectionMatrix()
  }
  on(window, 'resize', resize)
  resize()
  scene.updateMatrixWorld(true)
  setView('overview', true)
  let last = performance.now()
  renderer.setAnimationLoop((time) => {
    frame(clamp((time - last) / 1000, 0, 0.05))
    last = time
  })
  onProgress?.(1)

  return {
    setView,
    changeEye,
    setNight: (value) => (nightTo = value ? 1 : 0),
    /** The stick of a phone: -1..1 both ways, `run` when it is pulled far. */
    stick(x, y, run) {
      player.joy = [x, y]
      player.run = run
    },
    inside: { camera, frame, mirror, player, renderer, scene },
    dispose() {
      stop.abort()
      clearTimeout(fade)
      renderer.setAnimationLoop(null)
      if (locked()) document.exitPointerLock()
      orbit.dispose()
      scene.traverse(({ geometry, material }) => {
        geometry?.dispose()
        for (const value of Object.values(material ?? {})) if (value?.isTexture) value.dispose()
        material?.dispose?.()
      })
      for (const map of Object.values(env)) map.dispose()
      renderer.dispose()
    },
  }
}
