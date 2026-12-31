// Main entry point for the procedural winter courtyard module (three.js r183, ES modules).
// Self-contained: imports only from 'three', 'three/addons/...', and local './*.js'.
import * as THREE from 'three'
import { Tracker, createUniforms } from './utils.js'
import { createMaterials } from './materials.js'
import { createSky } from './sky.js'
import { createTerrain } from './terrain.js'
import { createBuildingsAndProps } from './buildings.js'
import { createTrees } from './trees.js'
import { createHeroCar } from './car.js'
import { createSnowSystem } from './snow.js'

/**
 * Creates a standalone winter courtyard scene and controller, step by step: the page stays alive.
 * @param {object} opts
 * @param {THREE.WebGLRenderer} opts.renderer
 * @param {'high'|'low'} [opts.quality='high']
 * @param {boolean} [opts.motion=true]
 * @param {() => Promise} [opts.pause] lets the page breathe between two steps
 */
export async function createYard({ renderer, quality = 'high', motion = true, pause } = {}) {
  const q = quality === 'low' ? 'low' : 'high'
  const scene = new THREE.Scene()
  scene.name = 'winterYard'

  const tracker = new Tracker()
  const U = createUniforms(motion)
  const mats = createMaterials(U, tracker, q)
  const sky = createSky(renderer, scene, U, tracker, q)
  await pause?.()
  const terrain = createTerrain(scene, mats, tracker, q)
  await pause?.()
  const bldgs = createBuildingsAndProps(scene, mats, U, tracker, q)
  await pause?.()
  const trees = createTrees(scene, mats, U, tracker, q)
  await pause?.()
  const car = createHeroCar(scene, mats, U, tracker, q)

  const api = {
    scene,
    sunDir: sky.sunDir,
    lights: car.lights,
    onHit: null,
    update,
    setMood,
    render,
    prepare,
    throwBall: null,
    breakLight,
    restore,
    dispose,
  }

  const snow = createSnowSystem(scene, mats, U, tracker, {
    quality: q,
    car,
    parkedCarBoxes: bldgs.parkedCarBoxes,
    treeColliders: trees.treeColliders,
    shedPoints: trees.shedPoints,
    getOnHit: () => api.onHit,
  })
  api.throwBall = snow.throwBall

  // Save/restore scratch objects so render() allocates nothing per frame
  const _savedClear = new THREE.Color()
  const _savedViewport = new THREE.Vector4()
  const _savedScissor = new THREE.Vector4()
  let shadowDirty = true

  function setMood(weights) {
    sky.setMood(weights)
    if (sky.consumeShadowDirty()) shadowDirty = true
  }

  function breakLight(index) {
    car.breakLight(index)
    if (car.consumeShadowDirty()) shadowDirty = true
  }

  function restore() {
    car.restore()
    if (car.consumeShadowDirty()) shadowDirty = true
  }

  function update(t, dt, camera) {
    const time = Number.isFinite(t) ? t : 0
    const stepDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.05)
    const animT = motion ? time : 0

    U.uRealTime.value = time
    U.uTime.value = animT
    U.uWind.value = motion ? 0.65 + 0.16 * Math.sin(animT * 0.43) : 0

    sky.update(camera)
    bldgs.update(time, animT)
    car.update(time, stepDt, animT)
    snow.update(time, stepDt, motion)

    if (sky.consumeShadowDirty() || car.consumeShadowDirty() || snow.consumeShadowDirty()) {
      shadowDirty = true
    }
  }

  /**
   * Compiles the shaders in the background: without it the first frame stops the page for seconds.
   * Shaders depend on where they draw, so `target` is the picture the yard will be drawn into.
   */
  async function prepare(camera, target) {
    const { shadowMap } = renderer
    const inPicture = (compile) => {
      const before = [renderer.getRenderTarget(), shadowMap.enabled, shadowMap.type]
      shadowMap.enabled = q === 'high'
      shadowMap.type = THREE.PCFShadowMap
      renderer.setRenderTarget(target)
      try {
        return compile()
      } finally {
        renderer.setRenderTarget(before[0])
        ;[, shadowMap.enabled, shadowMap.type] = before
      }
    }
    await inPicture(() => sky.prepare(camera))
    bakeSky()
    await pause?.()
    await Promise.all(
      [scene, car.spare].map((what) => inPicture(() => renderer.compileAsync(what, camera, scene))),
    )
  }

  function bakeSky() {
    renderer.getViewport(_savedViewport)
    renderer.getScissor(_savedScissor)
    renderer.getClearColor(_savedClear)
    const [target, scissorTest, clearAlpha] = [
      renderer.getRenderTarget(),
      renderer.getScissorTest(),
      renderer.getClearAlpha(),
    ]
    const [toneMapping, exposure, autoClear] = [
      renderer.toneMapping,
      renderer.toneMappingExposure,
      renderer.autoClear,
    ]
    sky.bakeEnvIfNeeded()
    renderer.setRenderTarget(target)
    renderer.setViewport(_savedViewport)
    renderer.setScissor(_savedScissor)
    renderer.setScissorTest(scissorTest)
    renderer.setClearColor(_savedClear, clearAlpha)
    Object.assign(renderer, { toneMapping, toneMappingExposure: exposure, autoClear })
  }

  /**
   * Renders the courtyard scene into the current renderTarget (or explicit `target` when
   * passed and different) without resetting host scissor/viewport/renderTarget on steady
   * frames. Shadow maps and PMREM env map update only when mood or car/ball state changes.
   */
  function render(camera, target) {
    const prevTarget = renderer.getRenderTarget()
    const prevAutoClear = renderer.autoClear
    const prevToneMapping = renderer.toneMapping
    const prevExposure = renderer.toneMappingExposure
    const prevShadowEnabled = renderer.shadowMap.enabled
    const prevShadowAuto = renderer.shadowMap.autoUpdate
    const prevShadowType = renderer.shadowMap.type
    const prevShadowNeeds = renderer.shadowMap.needsUpdate

    const switchTarget = target !== undefined && target !== prevTarget

    let prevScissorTest = false
    if (switchTarget) {
      renderer.getViewport(_savedViewport)
      renderer.getScissor(_savedScissor)
      prevScissorTest = renderer.getScissorTest()
    }

    try {
      // Refresh PMREM environment map only on init or mood change, then restore host state
      if (sky.isEnvDirty()) bakeSky()

      if (sky.consumeShadowDirty() || car.consumeShadowDirty() || snow.consumeShadowDirty()) {
        shadowDirty = true
      }

      const wantShadows = q === 'high'
      renderer.shadowMap.enabled = wantShadows
      renderer.shadowMap.autoUpdate = false
      if (wantShadows) {
        if (renderer.shadowMap.type !== THREE.PCFShadowMap) {
          renderer.shadowMap.type = THREE.PCFShadowMap
        }
        if (shadowDirty) {
          renderer.shadowMap.needsUpdate = true
          shadowDirty = false
        } else {
          renderer.shadowMap.needsUpdate = false
        }
      }

      renderer.autoClear = true
      if (switchTarget) {
        renderer.setRenderTarget(target)
      }
      renderer.render(scene, camera)
    } finally {
      if (switchTarget) {
        renderer.setRenderTarget(prevTarget)
        renderer.setViewport(_savedViewport)
        renderer.setScissor(_savedScissor)
        renderer.setScissorTest(prevScissorTest)
      }
      renderer.autoClear = prevAutoClear
      renderer.toneMapping = prevToneMapping
      renderer.toneMappingExposure = prevExposure
      renderer.shadowMap.enabled = prevShadowEnabled
      renderer.shadowMap.autoUpdate = prevShadowAuto
      if (renderer.shadowMap.type !== prevShadowType) {
        renderer.shadowMap.type = prevShadowType
      }
      renderer.shadowMap.needsUpdate = prevShadowNeeds
    }
  }

  // Run one initial zero-dt update so dynamic transforms/uniforms are ready immediately
  update(0, 0, null)

  function dispose() {
    sky.dispose()
    tracker.dispose()
    scene.clear()
  }

  // Keep reference to terrain count for debugging if needed without polluting contract
  scene.userData.instanceCount =
    terrain.curbCount +
    bldgs.instanceCount +
    trees.instanceCount +
    car.instanceCount +
    snow.instanceCount

  return api
}
