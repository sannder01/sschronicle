// The room itself: a glTF whose light is baked for day and for evening. Big surfaces keep the light
// in textures (lm_*), small things in their vertices (vc_*), glass and lamps glow on their own (fx).
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

const ATLASES = ['furn', 'prop', 'shell', 'win']

/** Blender's axes to three's. */
export const at = (x, y, z) => new THREE.Vector3(x, z, -y)

export function gltf(buffer) {
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  return loader.parseAsync(buffer, '')
}

export async function texture(buffer) {
  const url = URL.createObjectURL(new Blob([buffer], { type: 'image/webp' }))
  try {
    const map = await new THREE.TextureLoader().loadAsync(url)
    map.flipY = false
    map.colorSpace = THREE.NoColorSpace
    map.generateMipmaps = false
    map.minFilter = THREE.LinearFilter
    return map
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Blurred reflections of the room: `{ day, night }`. */
export async function reflections(renderer, pack) {
  const generator = new THREE.PMREMGenerator(renderer),
    out = {}
  for (const time of ['day', 'night']) {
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

// three's own light is replaced by the baked one: day and evening are mixed in the shader
function bakedLight(kind) {
  const read =
    kind === 'lm'
      ? 'vec3 a_=texture2D(lightMap,vLightMapUv).rgb;vec3 b_=texture2D(tN,vLightMapUv).rgb;'
      : 'vec3 a_=vec3(vL1.x,1.-vL1.y,vL2.x);vec3 b_=vec3(1.-vL2.y,vL3.x,1.-vL3.y);'
  return THREE.ShaderChunk.lights_fragment_maps
    .replace('irradiance += getIBLIrradiance( geometryNormal );', '')
    .replace(
      /#ifdef USE_LIGHTMAP[\s\S]*?#endif/,
      `${read}
      vec3 lmI=mix(a_*a_*a_,b_*b_*b_,mixv)*8.;lmI+=amb*exp(-14.*dot(lmI,vec3(.3,.6,.1)));
      float lmL=dot(lmI,vec3(.3,.6,.1));float so=clamp(sqrt(lmL)*.85,.02,1.1);
      irradiance+=lmI*3.14159265;`,
    )
    .replace(
      'radiance += iblRadiance;',
      'radiance += mix(iblRadiance*so*spec,lmI*.75,smoothstep(.35,.9,material.roughness));',
    )
    .replace('clearcoatRadiance += getIBLRadiance', 'clearcoatRadiance += so*spec*getIBLRadiance')
}

function bake(material, kind, maps, uniforms) {
  if (kind === 'lm') {
    material.lightMap = maps[0]
    material.lightMap.channel = 1
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    let head = 'uniform float mixv;uniform float spec;uniform float amb;\n'
    if (kind === 'lm') {
      shader.uniforms.tN = { value: maps[1] }
      head += 'uniform sampler2D tN;\n'
    } else {
      const light = 'varying vec2 vL1;varying vec2 vL2;varying vec2 vL3;\n'
      head += light
      shader.vertexShader =
        'attribute vec2 lA;attribute vec2 lB;attribute vec2 lC;\n' +
        light +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvL1=lA;vL2=lB;vL3=lC;',
        )
    }
    shader.fragmentShader =
      head +
      shader.fragmentShader.replace('#include <lights_fragment_maps>', () => bakedLight(kind))
  }
  material.customProgramCacheKey = () => 'room-' + kind
}

const GLASS = {
  glass: { opacity: 0.1, color: 0xffffff, roughness: 0.04, envMapIntensity: 0.7 },
  smoke: { opacity: 0.2, color: 0x0c0c10, roughness: 0.04, envMapIntensity: 0.35 },
  lid: { opacity: 0.07, roughness: 0.06, envMapIntensity: 0.6 },
  lidedge: { opacity: 0.34, roughness: 0.06, envMapIntensity: 0.6 },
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
 * Loads the room: `{ scene, groups, spins, sky, glass }`. `groups` are meshes by the name of their
 * group, `spins` turn by themselves, `glass` is the sheet of the mirror.
 */
export async function loadRoom(renderer, pack, uniforms) {
  const maps = {}
  for (const atlas of ATLASES)
    maps[atlas] = [
      await texture(pack.file(`lm_${atlas}_day`)),
      await texture(pack.file(`lm_${atlas}_night`)),
    ]
  const { scene } = await gltf(pack.file('room')),
    materials = new Map(),
    groups = {},
    sharp = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  let sky, glass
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
      ]) {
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
  return { scene, groups, spins, sky, glass }
}
