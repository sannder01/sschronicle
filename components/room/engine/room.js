// A 3D room to look at and to walk around in. Knows nothing about React: the page gives a canvas and
// an opened pack (components/room/pack.mjs) and gets a small set of controls back.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Acts, sheetFrame } from './acts.js'
import { at, gltf, loadRoom, pause, reflections, texture, upload } from './baked.js'
import { Diary } from './book.js'
import { Hero } from './hero.js'
import { Mirror } from './mirror.js'
import { Outside } from './outside.js'
import { Player } from './player.js'
import { Seats } from './seats.js'
import { Sun, sunUniforms } from './sun.js'
import { Window } from './window.js'

const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
// what the light is made of: the colour behind the room, the exposure, the plain sky before the yard
const LIGHTS = {
  day: { back: new THREE.Color(0x17181b), exposure: 1.36, sky: new THREE.Color(0xf2f7ff) },
  night: { back: new THREE.Color(0x08080c), exposure: 1.45, sky: new THREE.Color(0x0b1226) },
  gold: {
    back: new THREE.Color(0x130f0e),
    exposure: 1.12,
    sky: new THREE.Color(0xf0b070),
    // the shade is darker than it was baked, so that the sun stands out
    soft: 0.42,
  },
}
const TIMES = ['day', 'night', 'gold']
const PHOTO_FOV = 53.3

/**
 * `motion: false` makes the camera jump instead of flying between the views, `fine: false` is for
 * phones, `signal` stops the work when the page has gone. `on.view(key)` tells when the view changes by itself (a walking key pressed in the overview),
 * `on.near(key)` what the hero can use from where he stands, `on.scene({ key, phase })` how his act
 * goes (acts.js).
 */
export async function createRoom(options) {
  const stop = new AbortController()
  try {
    return await build(options, stop)
  } catch (error) {
    stop.abort()
    throw error
  }
}

async function build(
  { canvas, pack, motion = true, fine = true, signal, on: tell = {}, onProgress },
  stop,
) {
  const { meta } = pack,
    { w: W, l: L, h: H } = meta.size
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.setPixelRatio(Math.min(devicePixelRatio, fine ? 2 : 1.75))
  renderer.autoClear = false
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(PHOTO_FOV, 1, 0.02, 60),
    rays = sunUniforms(),
    uniforms = {
      mixw: { value: new THREE.Vector3(1, 0, 0) },
      spec: { value: 1 },
      amb: { value: 0.16 },
      ...rays,
    },
    back = LIGHTS.day.back.clone(),
    on = (target, type, listener, options) =>
      target.addEventListener(type, listener, { signal: stop.signal, ...options }),
    // what has to be done when the room goes. Not with on(): a signal takes the listeners that hang
    // on it off before it tells them anything
    atEnd = (run) => stop.signal.addEventListener('abort', run, { once: true }),
    // everything the room has given to the video card goes with its context
    free = () => {
      renderer.dispose()
      renderer.forceContextLoss()
    }
  let outside = null
  atEnd(() => {
    renderer.setAnimationLoop(null)
    // the yard that is being made needs the video card to the end
    if (outside) outside.gone = true
    if (outside?.asked) outside.asked.then(free)
    else free()
  })

  const env = await reflections(renderer, pack)
  scene.environment = env.day
  signal?.throwIfAborted()
  onProgress?.(0.3)
  const loaded = await loadRoom(renderer, pack, uniforms, { max: fine ? 4096 : 1536 }),
    { scene: room, groups, spins, sky, glass, screen } = loaded
  signal?.throwIfAborted()
  scene.add(room, ...spins)
  onProgress?.(0.8)
  const folds = await texture(pack.file('folds'))
  folds.generateMipmaps = true
  folds.minFilter = THREE.LinearMipmapLinearFilter
  folds.anisotropy = 8
  upload(renderer, folds)
  const hero = new Hero(await gltf(pack.file('hero')), folds, rays),
    player = new Player(scene, hero, pack.file('nav'), meta),
    mirror = glass && new Mirror(glass, scene, renderer)
  signal?.throwIfAborted()
  onProgress?.(0.95)

  // ---- what moves in the room and what is behind its window
  const sun =
      meta.sun &&
      new Sun({ renderer, scene, uniforms: rays, look: meta.sun, room: meta.size, at, fine }),
    sash = meta.window && new Window({ scene, groups, look: meta.window }),
    diary = meta.book && new Diary({ scene, groups, look: meta.book, uniforms }),
    seats =
      meta.seats &&
      new Seats({
        player,
        scene,
        seats: meta.seats,
        chair: groups.vc_spinchair,
      })
  if (meta.sky) outside = new Outside({ renderer, scene, sheet: meta.sky, fine, motion })
  if (sun) {
    for (const mesh of [...(groups.fx_W ?? []), ...(groups.fx_dsh_W ?? [])])
      mesh.userData.noShadow = true
    scene.traverse((mesh) => {
      if (mesh.isMesh && mesh.material.transparent) mesh.userData.noShadow = true
    })
    sun.cast(scene)
    sun.cast(hero.root, true)
    if (seats?.chair) sun.cast(seats.chair, true)
  }

  // out of the window only the sheet of the yard is drawn
  const yardOnly = new THREE.Scene(),
    alone = new THREE.Camera()
  if (outside) yardOnly.add(outside.cover)

  // ---- walls hide when the camera looks from behind them, like in a doll's house
  const walls = []
  const wall = (name, hidden, window) =>
    walls.push({
      hidden,
      window,
      meshes: Object.entries(groups)
        .filter(([key]) => name.test(key))
        .flatMap(([, meshes]) => meshes),
    })
  const around = (c) => c.y > H || c.x < 0 || c.x > W || -c.z < -1.8 || -c.z > L + 0.3
  wall(/_L$/, (c) => c.x < -0.01)
  wall(/_R$/, (c) => c.x > W + 0.02)
  wall(/_D$/, (c) => -c.z < -0.02)
  wall(/_W$/, (c) => -c.z > L + 0.02, true)
  wall(/_ceil$/, (c) => c.y > H - 0.02)
  wall(/_B$/, around)
  wall(/^fx_W$/, () => false)
  wall(/^fx_dsh_W$/, () => false)
  // the sheet of the yard is in the place of the painted sky
  for (const mesh of groups.fx_W ?? [])
    if (mesh.material.name === 'sky') {
      if (outside) mesh.removeFromParent()
      else walls.push({ hidden: around, meshes: [mesh], sky: true })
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

  // fly: between two views, orbit: around the room, look: from a point, play: the game,
  // still: an act holds the camera, lean: out of the window
  let mode = 'fly',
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
    if (key !== 'play') {
      if (locked()) document.exitPointerLock()
      letGo()
    }
    view = key
    const to = VIEWS[key]()
    // a sharp turn would only smear: cross-fade instead
    if (!now && !to.ms && camera.quaternion.angleTo(to.q) > 1.6) {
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
    fly.t = Math.min(1, fly.t + (dt * 1000) / (to.ms ?? 1250))
    if (playing()) {
      player.camera(dt)
      to.p.copy(player.eye)
      to.q.copy(player.q)
    }
    const k = ease(fly.t),
      fov = view === 'overview' || playing() || to.ms ? to.fov : fit(to.fov)
    if (to.over) {
      const [a, b] = [from.p.clone().lerp(to.over, k), to.over.clone().lerp(to.p, k)]
      camera.position.lerpVectors(a, b, k)
    } else camera.position.lerpVectors(from.p, to.p, k)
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
    else if (to.ms) mode = view === 'out' ? 'lean' : 'still'
    else {
      mode = 'look'
      euler.setFromQuaternion(camera.quaternion)
      Object.assign(head, { yaw: euler.y, pitch: euler.x, roll: euler.z })
    }
  }

  // ---- acts of the hero
  const acts =
    seats &&
    new Acts({
      player,
      seats,
      sash,
      outside,
      diary,
      frames: { screen: screen && sheetFrame(screen), book: diary?.frame },
      views: VIEWS,
      motion,
      setView,
      onNear: (key) => tell.near?.(key),
      onScene(state) {
        if (state?.phase === 'going') letGo()
        tell.scene?.(state)
      },
    })
  const over = new THREE.PerspectiveCamera()
  /** The diary on the desk, for those who write in it (components/room/diary). */
  const book = diary && {
    /** The living pages lie on it, the key Escape is theirs. */
    taken: false,
    /** Is called when the camera has moved over the book. */
    onMove: null,
    size: diary.page,
    /** How far up the picture is moved now, in pixels. */
    get pan() {
      return acts.reading.pan
    },
    /**
     * The corners of the open pages in the pixels of the window: `{ left, right }`. `still`: as they
     * are seen when the book lies open and the camera has come to its place over it.
     */
    corners(still) {
      if (!still) return diary.corners(camera)
      const { p, q, fov } = acts.bookView(1)
      over.position.copy(p)
      over.quaternion.copy(q)
      Object.assign(over, { fov, aspect: camera.aspect })
      over.updateProjectionMatrix()
      over.updateMatrixWorld()
      return diary.corners(over)
    },
    write: (pages) => diary.write(pages),
    fade: (to, ms) => diary.fade(to, motion ? ms : 0),
    turn: (options) => diary.turn({ ...options, ...(motion ? null : { ms: 1 }) }),
    pull: (p) => diary.pull(p),
    drop: (over) => diary.drop(over),
    /** `{ side, pan }`: which page a narrow window shows, how far up the picture is moved. */
    look(place, now) {
      acts.read(place, now)
      sliding = true
    },
    /** Draws it right now, so that the page and the book change in the same frame. */
    draw: () => frame(0),
  }

  /** Begins an act: in the game he walks up to a thing near him, otherwise he is already there. */
  function act(key = acts?.close) {
    if (!acts || !key || acts.key) return false
    if (locked()) document.exitPointerLock()
    if (key === 'window') outside?.load()
    const game = playing(),
      begun = acts.begin(key, game ? 'play' : 'overview', game && acts.close === key)
    // from a close view of a thing it ends in the overview: he would stand right before the camera
    if (begun && !game) tell.view?.('overview')
    return begun
  }

  // ---- controls
  const keys = {},
    pointers = new Map(),
    typing = ({ target }) => target.isContentEditable || target.closest?.('input, textarea, select')
  let pinch = 0,
    tap = null
  /** As if every key and every finger went up: their own events may never come. */
  function letGo() {
    for (const code in keys) keys[code] = 0
    player.joy = [0, 0]
    player.run = false
    pointers.clear()
    pinch = 0
    tap = null
  }
  const changeEye = () => {
    player.first = !player.first
    if (!player.first) player.dist = Math.max(player.dist, 1.5)
  }
  on(window, 'keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || typing(event)) return
    if (acts?.key) {
      const { key, phase } = acts,
        // when the site or the pages of the diary have come, the way back is on them
        free = key === 'window' || phase === 'going' || (key === 'diary' && !book.taken)
      if (free && (event.code === 'Escape' || (key === 'window' && event.code === 'KeyE')))
        acts.leave()
      return
    }
    keys[event.code] = 1
    if (!playing()) {
      if (/^(Key[WASD]|Arrow)/.test(event.code)) {
        setView('play')
        tell.view?.('play')
      }
      return
    }
    if (event.code === 'KeyV' && !event.repeat) changeEye()
    if (event.code === 'KeyE' && !event.repeat) act()
    if (event.code.startsWith('Arrow')) event.preventDefault()
  })
  on(window, 'keyup', (event) => (keys[event.code] = 0))
  on(window, 'blur', letGo)

  const locked = () => document.pointerLockElement === canvas
  const zoom = (by) => {
    camera.fov = mode === 'lean' ? clamp(camera.fov + by, 18, 60) : clamp(camera.fov + by, 16, 88)
    camera.updateProjectionMatrix()
  }
  on(canvas, 'click', (event) => {
    if (mode !== 'play' || acts?.key || event.pointerType === 'touch' || locked()) return
    // refused lock is fine: dragging works too
    canvas.requestPointerLock?.()?.catch?.(() => {})
  })
  on(window, 'mousemove', (event) => {
    if (locked() && mode === 'play') player.look(event.movementX * 0.0024, event.movementY * 0.0024)
  })
  const held = () => mode === 'look' || mode === 'lean' || (playing() && !acts?.key)
  on(canvas, 'pointerdown', (event) => {
    if (!held() || locked()) return
    tap = mode === 'lean' && !pointers.size ? [event.clientX, event.clientY] : null
    pointers.set(event.pointerId, [event.clientX, event.clientY])
    canvas.setPointerCapture(event.pointerId)
    pinch = 0
  })
  on(canvas, 'pointermove', (event) => {
    const old = pointers.get(event.pointerId)
    if (!old || !held()) return
    const dx = event.clientX - old[0],
      dy = event.clientY - old[1]
    pointers.set(event.pointerId, [event.clientX, event.clientY])
    if (tap && Math.hypot(event.clientX - tap[0], event.clientY - tap[1]) > 8) tap = null
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()],
        apart = Math.hypot(a[0] - b[0], a[1] - b[1])
      if (pinch && playing()) player.zoom((pinch - apart) * 0.008)
      else if (pinch) zoom((pinch - apart) * 0.12)
      pinch = apart
    } else if (playing()) player.look(dx * 0.0052, dy * 0.0052)
    else {
      const k = ((camera.fov / innerHeight) * Math.PI) / 180
      if (mode === 'lean') return acts.turnHead(dx * k, dy * k)
      head.yaw += dx * k
      head.pitch = clamp(head.pitch + dy * k, -1.45, 1.45)
      head.roll *= 0.9
    }
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    on(canvas, type, (event) => {
      pointers.delete(event.pointerId)
      pinch = 0
      // a press without a move is a snowball
      if (tap && type === 'pointerup' && mode === 'lean')
        acts.throwBall(
          camera,
          (event.clientX / innerWidth) * 2 - 1,
          1 - (event.clientY / innerHeight) * 2,
        )
      tap = null
    })
  on(
    canvas,
    'wheel',
    (event) => {
      if (mode === 'orbit' || mode === 'still') return
      event.preventDefault()
      if (playing()) player.zoom(event.deltaY * 0.0016)
      else zoom(event.deltaY * 0.03)
    },
    { passive: false },
  )

  // ---- light
  const share = [1, 0, 0], // of the day, the evening and the sunset
    goal = [1, 0, 0]
  let asked = 'day'
  /** 'day', 'night' or 'gold'. The light of the sunset is read when it is wanted for the first time. */
  async function setLight(time) {
    asked = time
    if (time === 'gold') await loaded.gold()
    if (asked !== time || stop.signal.aborted) return
    TIMES.forEach((name, i) => (goal[i] = name === time ? 1 : 0))
  }
  const blend = (key) => share.reduce((sum, part, i) => sum + part * LIGHTS[TIMES[i]][key], 0)
  const paint = (color, key) => {
    color.setRGB(0, 0, 0)
    share.forEach((part, i) => {
      const from = LIGHTS[TIMES[i]][key]
      color.r += from.r * part
      color.g += from.g * part
      color.b += from.b * part
    })
    return color
  }
  let mood = ''
  function light(dt) {
    const pace = motion ? Math.min(1, dt * 2.6) : 1
    let moving = false
    share.forEach((part, i) => {
      const next = part + (goal[i] - part) * pace
      share[i] = Math.abs(goal[i] - next) < 0.002 ? goal[i] : next
      moving ||= share[i] !== goal[i]
    })
    const top = Math.max(...share),
      [day, night, gold] = share
    uniforms.mixw.value.set(day, night, gold * LIGHTS.gold.soft)
    uniforms.spec.value = 0.25 + 0.75 * Math.abs(top * 2 - 1)
    // seen from outside, the dark corners of a doll's house need a little light
    const dark = view === 'overview' ? 0.16 * day + 0.05 * night + 0.07 * gold : 0.004
    uniforms.amb.value += (dark - uniforms.amb.value) * Math.min(1, dt * 4)
    scene.environment = env[TIMES[share.indexOf(top)]] ?? env.day
    renderer.toneMappingExposure = blend('exposure')
    renderer.setClearColor(paint(back, 'back'), 1)
    mirror?.bg.material.uniforms.c.value.copy(back)
    if (outside) paint(outside.uniforms.plain.value, 'sky')
    else if (sky) paint(sky.emissive, 'sky')
    player.mix = share
    if (sun) sun.power = gold
    if (sash && sash.up !== gold) {
      sash.setBlinds(gold)
      if (sun) sun.dirty = true
    }
    const now = share.map((part) => part.toFixed(3)).join()
    if (now !== mood) outside?.setMood(share)
    mood = now
    return moving
  }

  // ---- frames
  let out = false // the camera of the act looks out into the yard, not back into the room
  const show = () => {
    for (const { meshes, hidden, sky: far, window } of walls) {
      const passing =
        !far && fly && ((fly.t < 0.8 && hidden(fly.from.p)) || (fly.t > 0.2 && hidden(fly.to.p)))
      // through the open door one goes past the frame, not through a wall
      const inside = !hidden(camera.position),
        frame = window && acts?.key === 'window' && (inside || out)
      const visible = frame || (inside && !passing)
      for (const mesh of meshes) mesh.visible = visible
    }
    hero.body.visible = !hides()
    if (sun) sun.air.visible = sun.dust.visible = sun.power > 0.001
    if (outside) outside.uniforms.asPhoto.value = 0
  }
  // he must not stand before his own eyes
  const hides = () => {
    if (mode === 'play') return player.hide
    if (view === 'book') return true // his hands would lie on the page
    if (view === 'screen' || view === 'out') {
      const { x, y, z } = camera.position
      return Math.hypot(x - player.p.x, z - player.p.z) < 0.52 && y < 1.9
    }
    return false
  }
  // the mirror always sees the whole room and the hero, even when he looks with his own eyes
  const showAll = () => {
    for (const { meshes } of walls) for (const mesh of meshes) mesh.visible = true
    hero.body.visible = true
    if (sun) sun.air.visible = false
    if (outside) outside.uniforms.asPhoto.value = 1
  }
  let time = 0,
    last = 0,
    asleep = false,
    sliding = false, // the camera goes to the other page, or it has to be there at once
    opened = 0 // how far the book was open when the camera took its place
  /** The camera of an act in its place; the page that lies on the book moves with it. */
  function stand() {
    const { p, q, fov } = VIEWS[view]()
    camera.position.copy(p)
    camera.quaternion.copy(q)
    camera.fov = fov
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if (view !== 'book') return
    opened = diary.k
    book.onMove?.()
  }
  function frame(dt) {
    time += dt
    light(dt)
    for (const axis of spins) axis.rotation.x -= dt * 17
    player.key = keys
    if (!playing()) {
      player.gaze = camera.position
      player.eye.copy(camera.position)
    }
    if (acts) {
      const swung = sash?.open
      acts.update(dt, mode !== 'fly')
      if (sun && swung !== sash?.open) sun.dirty = true
      // at the desk he looks at what he does
      if (seats.k > 0.6) player.gaze = seats.look
    }
    player.update(dt, playing())
    diary?.update(dt)
    if (mode === 'fly') flight(dt)
    else if (mode === 'still' && view === 'book') {
      const asked = sliding
      sliding = acts.slide(dt)
      // with the last step of the opening the act has already come to its end
      if (asked || acts.phase !== 'here' || opened !== diary.k) stand()
    } else if (mode === 'orbit') orbit.update()
    else if (mode === 'play') {
      player.camera(dt)
      camera.position.copy(player.eye)
      camera.quaternion.copy(player.q)
    } else if (mode === 'lean') acts.leanOut(camera)
    else if (mode === 'look')
      camera.quaternion.setFromEuler(euler.set(head.pitch, head.yaw, head.roll))
    camera.updateMatrixWorld()
    sun?.update(time, camera, showAll)
    out = acts?.key === 'window' && camera.matrixWorld.elements[10] > 0
    outside?.draw(camera, dt, out)
    if (outside?.wide) {
      // behind the frame there is nothing of the room to draw
      renderer.clear()
      alone.layers.set(0)
      renderer.render(yardOnly, alone)
    } else if (mirror) mirror.draw(renderer, scene, camera, showAll, show)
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
    if (mode === 'lean') camera.fov = acts.outFov()
    standAnew()
  }
  /** The window has another size now: the camera has another place. */
  function standAnew() {
    if (fly) fly.to = VIEWS[view]()
    camera.updateProjectionMatrix()
    if (mode === 'still') stand()
    last = 0
  }
  on(window, 'resize', resize)
  resize()
  scene.updateMatrixWorld(true)
  setView('overview', true)
  // pictures and shaders are made ready one by one in the background: the page must not stop
  // while its bar is filling, nor right after the room has appeared
  const pictures = new Set()
  scene.traverse(({ material }) => {
    for (const value of Object.values(material ?? {}))
      if (value?.isTexture && value.image && !value.isRenderTargetTexture) pictures.add(value)
  })
  for (const picture of pictures) {
    renderer.initTexture(picture)
    await pause()
    signal?.throwIfAborted()
  }
  await Promise.all([
    renderer.compileAsync(scene, camera),
    outside && renderer.compileAsync(yardOnly, alone),
  ])
  last = performance.now()
  renderer.setAnimationLoop((now) => {
    // before the monitor and over the open diary nothing moves by itself: the video card may rest
    const calm = mode === 'still' && acts.phase === 'here' && !sliding && !diary?.busy
    if (asleep || (calm && now - last < 160)) return
    frame(clamp((now - last) / 1000, 0, 0.05))
    last = now
  })
  frame(0)
  onProgress?.(1)
  // the yard is heavy: it comes when the room is already there
  const later = setTimeout(() => outside?.load(), 400)
  atEnd(() => [fade, later].forEach(clearTimeout))

  return {
    setView,
    changeEye,
    setLight,
    /** 'pc', 'diary' or 'window'; without a name, the thing next to the hero. */
    act,
    leave: () => acts?.leave(),
    /** What this room can do: an old file has no sunset and no seats. */
    can: {
      gold: !!env.gold,
      acts: ['pc', 'diary', 'window'].filter((key) => acts?.can(key)),
    },
    book,
    /** Where the picture of the monitor is in the window when he sits at the computer. */
    screenBox: () => acts?.screenBox(),
    /** Nothing of the room is seen: no frames until it is woken. */
    sleep: (value) => (asleep = value),
    /** The stick of a phone: -1..1 both ways, `run` when it is pulled far. */
    stick(x, y, run) {
      player.joy = [x, y]
      player.run = run
    },
    inside: {
      LIGHTS,
      acts,
      camera,
      diary,
      frame,
      mirror,
      outside,
      player,
      renderer,
      sash,
      scene,
      seats,
      sun,
    },
    dispose() {
      if (locked()) document.exitPointerLock()
      orbit.dispose()
      stop.abort()
    },
  }
}
