// The room itself: a glTF whose light is baked for day, evening and sunset. Big surfaces keep the
// light in textures (lm_*), small things in their vertices (vc_*), glass and lamps glow on their own
// (fx). At sunset only the soft light is baked: the sun itself shines live (sun.js).
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { SUN, SUN_SOFT } from './sun.js'

const ATLASES = ['furn', 'prop', 'shell', 'win']

/** Blender's axes to three's. */
export const at = (x, y, z) => new THREE.Vector3(x, z, -y)

export function gltf(buffer) {
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  return loader.parseAsync(buffer, '')
}

/**
 * A picture is unpacked in the background, not in the middle of a frame.
 * `max` makes it smaller while it is read: a phone does not need all of it.
 */
export async function texture(buffer, max = 4096) {
  const raw = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }
  let image = await createImageBitmap(new Blob([buffer], { type: 'image/webp' }), raw)
  if (image.width > max) {
    const big = image,
      size = { resizeWidth: max, resizeHeight: Math.round((big.height * max) / big.width) }
    image = await createImageBitmap(big, { ...raw, ...size, resizeQuality: 'high' })
    big.close()
  }
  const map = new THREE.Texture(image)
  map.needsUpdate = true
  map.flipY = false
  map.colorSpace = THREE.NoColorSpace
  map.generateMipmaps = false
  map.minFilter = THREE.LinearFilter
  return map
}

/** Gives the picture to the video card and frees the memory it took. */
export function upload(renderer, map) {
  renderer.initTexture(map)
  map.image.close()
  return map
}

/** Lets the page breathe between two heavy steps. */
export const pause = () => globalThis.scheduler?.yield?.() ?? new Promise((go) => setTimeout(go))

/** Blurred reflections of the room: `{ day, night, gold }`. */
export async function reflections(renderer, pack) {
  const generator = new THREE.PMREMGenerator(renderer),
    out = {}
  for (const time of ['day', 'night', 'gold']) {
    if (!pack.has(`pano_${time}`)) continue
    const { data, width, height, type } = new HDRLoader().parse(pack.file(`pano_${time}`))
    const map = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, type)
    map.mapping = THREE.EquirectangularReflectionMapping
    map.colorSpace = THREE.LinearSRGBColorSpace
    map.minFilter = map.magFilter = THREE.LinearFilter
    map.flipY = true
    map.needsUpdate = true
    out[time] = generator.fromEquirectangular(map).texture
    map.dispose()
  }
  generator.dispose()
  return out
}

// three's own light is replaced by the baked one: day, evening and sunset are mixed in the shader
const MAPS = `vec3 lmI=vec3(0.),q_;
      if(mixw.x>0.){q_=texture2D(lightMap,vLightMapUv).rgb;lmI+=q_*q_*q_*mixw.x;}
      if(mixw.y>0.){q_=texture2D(tN,vLightMapUv).rgb;lmI+=q_*q_*q_*mixw.y;}
      if(mixw.z>0.){q_=texture2D(tG,vLightMapUv).rgb;lmI+=q_*q_*q_*mixw.z;}`
const VERTICES = `vec3 a_=vec3(vL1.x,1.-vL1.y,vL2.x),b_=vec3(1.-vL2.y,vL3.x,1.-vL3.y),c_=vec3(vL4.x,1.-vL4.y,vL5.x);
      vec3 lmI=a_*a_*a_*mixw.x+b_*b_*b_*mixw.y+c_*c_*c_*mixw.z;`
const SUNLIGHT = `
      if(sunK>0.){
        vec3 sunV=normalize(mat3(viewMatrix)*sunDir);
        if(dot(geometryNormal,sunV)>0.){
          float sunA=sunLit(vSun);
          if(sunA>0.){
            IncidentLight sunL;sunL.direction=sunV;sunL.color=sunC*(sunK*sunA);sunL.visible=true;
            RE_Direct(sunL,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
          }
        }
      }`
function bakedLight(kind) {
  return (
    THREE.ShaderChunk.lights_fragment_maps
      .replace('irradiance += getIBLIrradiance( geometryNormal );', '')
      .replace(
        /#ifdef USE_LIGHTMAP[\s\S]*?#endif/,
        `${kind === 'lm' ? MAPS : VERTICES}
      lmI*=8.;lmI+=amb*exp(-14.*dot(lmI,vec3(.3,.6,.1)));
      float lmL=dot(lmI,vec3(.3,.6,.1));float so=clamp(sqrt(lmL)*.85,.02,1.1);
      irradiance+=lmI*3.14159265;`,
      )
      .replace(
        'radiance += iblRadiance;',
        'radiance += mix(iblRadiance*so*spec,lmI*.75,smoothstep(.35,.9,material.roughness));',
      )
      .replace(
        'clearcoatRadiance += getIBLRadiance',
        'clearcoatRadiance += so*spec*getIBLRadiance',
      ) + SUNLIGHT
  )
}

function bake(material, kind, maps, uniforms) {
  if (kind === 'lm') {
    material.lightMap = maps.day
    material.lightMap.channel = 1
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    let head = `uniform vec3 mixw;uniform float spec;uniform float amb;varying vec3 vSun;\n${SUN}${SUN_SOFT}`,
      vertex = 'uniform mat4 sunM;uniform vec3 sunDir;varying vec3 vSun;\n'
    // the point is moved a little to the light, or a surface would shade itself
    let body =
      'vSun=(sunM*(modelMatrix*vec4(transformed,1.)+vec4(normalize(mat3(modelMatrix)*objectNormal)*.0035+sunDir*.004,0.))).xyz;'
    if (kind === 'lm') {
      shader.uniforms.tN = maps.night
      shader.uniforms.tG = maps.gold
      head += 'uniform sampler2D tN;uniform sampler2D tG;\n'
    } else {
      const light = 'varying vec2 vL1,vL2,vL3,vL4,vL5;\n'
      head += light
      vertex += 'attribute vec2 lA,lB,lC,lD,lE;\n' + light
      body += 'vL1=lA;vL2=lB;vL3=lC;vL4=lD;vL5=lE;'
    }
    shader.vertexShader =
      vertex +
      shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + body)
    shader.fragmentShader =
      head +
      shader.fragmentShader.replace('#include <lights_fragment_maps>', () => bakedLight(kind))
  }
  material.customProgramCacheKey = () => 'room-' + kind
}

/**
 * A thing that was not in the room when its light was baked. It gets the mean light of a mesh that
 * was: `geometry` is what to light, `near` is that mesh.
 */
export function litLike(material, geometry, near, uniforms) {
  const { count } = geometry.attributes.position
  for (const name of ['lA', 'lB', 'lC', 'lD', 'lE']) {
    const from = near.geometry.attributes[name],
      sum = [0, 0]
    for (let i = 0; i < from.count; i++) {
      sum[0] += from.getX(i) / from.count
      sum[1] += from.getY(i) / from.count
    }
    const data = new Float32Array(count * 2)
    for (let i = 0; i < count; i++) data.set(sum, i * 2)
    geometry.setAttribute(name, new THREE.BufferAttribute(data, 2))
  }
  if (!material.userData.baked) bake(material, 'vc', null, uniforms)
  material.userData.baked = true
}

const GLASS = {
  glass: { opacity: 0.1, color: 0xffffff, roughness: 0.04, envMapIntensity: 0.7 },
  smoke: { opacity: 0.2, color: 0x0c0c10, roughness: 0.04, envMapIntensity: 0.35 },
  fanblur: { opacity: 0.34, color: 0x8f86a8, envMapIntensity: 0.35 },
}
function glow(material) {
  const look = GLASS[material.name]
  if (look) {
    const { color, ...rest } = look
    Object.assign(material, rest, { transparent: true, depthWrite: false })
    if (color !== undefined) material.color.set(color)
  }
  if (material.name === 'sky') {
    material.color.set(0)
    material.emissive.set(0xffffff)
    material.emissiveIntensity = 3
  }
}

/**
 * Loads the room: `{ scene, groups, spins, sky, glass, screen, gold }`. `groups` are meshes by the
 * name of their group, `spins` turn by themselves, `glass` is the sheet of the mirror, `screen` is the
 * picture on the monitor, `gold()` reads the light of the sunset, which few open right away.
 */
export async function loadRoom(renderer, pack, uniforms, { max } = {}) {
  const maps = {},
    none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  none.needsUpdate = true
  const read = async (name) => {
    const map = await texture(pack.file(name), max)
    await pause()
    return upload(renderer, map)
  }
  await Promise.all(
    ATLASES.map(async (atlas) => {
      const [day, night] = await Promise.all(
        ['day', 'night'].map((time) => read(`lm_${atlas}_${time}`)),
      )
      maps[atlas] = { day, night: { value: night }, gold: { value: none } }
    }),
  )
  let golden
  const gold = () =>
    (golden ??= Promise.all(
      ATLASES.map(async (atlas) => {
        maps[atlas].gold.value = await read(`lm_${atlas}_gold`)
      }),
    ))
  const { scene } = await gltf(pack.file('room')),
    materials = new Map(),
    groups = {},
    sharp = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  let sky, glass, screen
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return
    let name = mesh.name
    for (let node = mesh; node && node !== scene; node = node.parent)
      if (/^(vc_|lm_|fx)/.test(node.name)) {
        name = node.name.replace(/_\d+$/, '')
        break
      }
    const kind = name.slice(0, 2)
    const atlas = name.startsWith('lm_s_')
      ? 'shell'
      : name.startsWith('lm_w_')
        ? 'win'
        : name.startsWith('lm_f')
          ? 'furn'
          : 'prop'
    if (kind === 'vc') {
      const geometry = mesh.geometry
      for (const [from, to] of [
        ['uv1', 'lA'],
        ['uv2', 'lB'],
        ['uv3', 'lC'],
        ['texcoord_4', 'lD'],
        ['texcoord_5', 'lE'],
      ]) {
        // an old file knows nothing of the sunset
        if (!geometry.attributes[from]) continue
        geometry.setAttribute(to, geometry.attributes[from])
        geometry.deleteAttribute(from)
      }
    }
    const source = mesh.material,
      key = `${source.name}|${kind === 'lm' ? atlas : kind}`
    if (!materials.has(key)) {
      const material = new THREE.MeshStandardMaterial()
      THREE.MeshStandardMaterial.prototype.copy.call(material, source)
      material.name = source.name
      material.side = THREE.DoubleSide
      for (const map of ['map', 'normalMap', 'roughnessMap', 'emissiveMap'])
        if (material[map]) material[map].anisotropy = sharp
      if (material.name === 'stick')
        Object.assign(material, {
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        })
      if (kind === 'fx') glow(material)
      else bake(material, kind, maps[atlas], uniforms)
      materials.set(key, material)
    }
    mesh.material = materials.get(key)
    if (mesh.material.name === 'sky') sky = mesh.material
    if (mesh.material.name === 'mirror') glass = mesh
    if (mesh.material.name === 'screen') screen = mesh
    mesh.frustumCulled = false
    ;(groups[name] ??= []).push(mesh)
  })
  scene.updateMatrixWorld(true)
  const spins = (pack.meta.spins ?? []).flatMap(([name, centre]) => {
    const blades = scene.getObjectByName(name)
    if (!blades) return []
    const axis = new THREE.Group()
    axis.position.copy(at(...centre))
    axis.updateMatrixWorld()
    axis.attach(blades)
    return [axis]
  })
  return { scene, groups, spins, sky, glass, screen, gold }
}
