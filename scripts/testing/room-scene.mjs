// A whole 3D room for the specs, made of boxes: a floor, a monitor with a chair, a diary with a stool
// and a figure on bones. The real room is private, and this one asks the engine for the same things.
import { deflateSync } from 'node:zlib'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const SIZE = { w: 3, l: 4, h: 2.5 },
  at = (x, y, z) => new THREE.Vector3(x, z, -y)

async function glb(scene) {
  // the exporter is written for a browser
  globalThis.FileReader ??= class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer()
      this.onloadend()
    }
  }
  return new Uint8Array(await new GLTFExporter().parseAsync(scene, { binary: true }))
}

/** One grey value for the whole picture. */
function png(value, side = 4) {
  const table = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
    return n >>> 0
  })
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]),
      [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)]
    length.writeUInt32BE(data.length)
    sum.writeUInt32BE((body.reduce((c, b) => table[(c ^ b) & 255] ^ (c >>> 8), ~0) ^ ~0) >>> 0)
    return Buffer.concat([length, body, sum])
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(side, 0)
  head.writeUInt32BE(side, 4)
  head.set([8, 2], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(side * 3, value)])
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.concat(Array(side).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const panorama = () =>
  Buffer.concat([
    Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 32 +X 64\n'),
    Buffer.alloc(64 * 32 * 4, 128),
  ])

const uvs = (geometry, names, value) => {
  for (const name of names)
    geometry.setAttribute(
      name,
      new THREE.BufferAttribute(
        new Float32Array(geometry.attributes.position.count * 2).fill(value),
        2,
      ),
    )
  return geometry
}

function furniture() {
  const scene = new THREE.Scene()
  const add = (name, material, geometry, place, color = '#999') => {
    if (name.startsWith('lm')) uvs(geometry, ['uv1'], 0.5)
    if (name.startsWith('vc')) uvs(geometry, ['uv1', 'uv2', 'uv3', 'texcoord_4', 'texcoord_5'], 0.5)
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, name: material }))
    mesh.name = name
    mesh.position.copy(place)
    scene.add(mesh)
  }
  const box = (x, y, z) => new THREE.BoxGeometry(x, z, y)
  add('lm_s_floor', 'floor', box(SIZE.w, SIZE.l, 0.02), at(1.5, 2, -0.01))
  add('lm_furn_desk', 'desk', box(0.8, 1.4, 0.04), at(0.42, 2, 0.72), '#222')
  add('lm_furn_white', 'white', box(1.6, 0.57, 0.04), at(1.94, 3.7, 0.74), '#eee')
  add('fx_B', 'screen', new THREE.PlaneGeometry(0.595, 0.335).rotateY(Math.PI / 2), at(0.3, 2, 1))
  add('vc_spinchair', 'chair', box(0.4, 0.4, 0.5), at(1.05, 2, 0.25), '#567')
  for (const [name, w, x, z] of [
    ['vc_diaB', 0.15, 0, 0.001],
    ['vc_diaP', 0.145, 0, 0.015],
    ['vc_diaF', 0.15, 0, 0.029],
    ['vc_diaS', 0.004, -0.076, 0.015],
    ['vc_diaZ', 0.01, 0.078, 0.015],
  ])
    add(name, 'leather', box(w, 0.2, 0.002), at(1.7 + x, 3.7, 0.76 + z), '#733')
  return glb(scene)
}

function figure() {
  // the parent, then where the bone begins: x to the left hand of the figure, y up, z forward
  const plan = { Hips: ['', 0, 0.95, 0], Spine: ['Hips', 0, 1.05, 0], Chest: ['Spine', 0, 1.22, 0] }
  Object.assign(plan, { Neck: ['Chest', 0, 1.48, 0], Head: ['Neck', 0, 1.56, 0] })
  for (const [side, s] of [
    ['L', 1],
    ['R', -1],
  ])
    Object.assign(plan, {
      ['ArmU' + side]: ['Chest', s * 0.18, 1.42, 0],
      ['ArmL' + side]: ['ArmU' + side, s * 0.2, 1.15, 0],
      ['Hand' + side]: ['ArmL' + side, s * 0.21, 0.9, 0],
      ['LegU' + side]: ['Hips', s * 0.09, 0.92, 0],
      ['LegL' + side]: ['LegU' + side, s * 0.09, 0.5, 0.01],
      ['Foot' + side]: ['LegL' + side, s * 0.09, 0.09, 0],
    })
  const bones = {},
    parts = [],
    root = new THREE.Group()
  for (const [name, [parent, x, y, z]] of Object.entries(plan)) {
    const bone = (bones[name] = Object.assign(new THREE.Bone(), { name })),
      from = plan[parent] ?? ['', 0, 0, 0]
    bone.position.set(x - from[1], y - from[2], z - from[3])
    ;(bones[parent] ?? root).add(bone)
    const part = new THREE.BoxGeometry(0.1, 0.16, 0.1).translate(x, y, z),
      { count } = part.attributes.position,
      fill = (Type, four) => new Type(Array.from({ length: count }, () => four).flat())
    part.setAttribute(
      'skinIndex',
      new THREE.BufferAttribute(fill(Uint16Array, [parts.length, 0, 0, 0]), 4),
    )
    part.setAttribute('skinWeight', new THREE.BufferAttribute(fill(Float32Array, [1, 0, 0, 0]), 4))
    part.setAttribute('color', new THREE.BufferAttribute(fill(Float32Array, [0.8, 0.8, 0.8]), 3))
    parts.push(uvs(part, ['uv1', 'uv2', 'uv3'], 0))
  }
  root.updateMatrixWorld(true)
  const mesh = new THREE.SkinnedMesh(
    mergeGeometries(parts),
    new THREE.MeshBasicMaterial({ name: 's_shirt', vertexColors: true }),
  )
  root.add(mesh)
  mesh.bind(new THREE.Skeleton(Object.values(bones)))
  return glb(new THREE.Scene().add(root))
}

/** The map of the floor: how far every 2 cm are from a wall, then the solid cells of 4 cm (none). */
function floor() {
  const [nx, ny, vx, vy, vz] = [160, 310, 80, 155, 65],
    data = new Uint8Array(10 + nx * ny + Math.ceil((vx * vy * vz) / 8))
  new Uint16Array(data.buffer, 0, 5).set([nx, ny, vx, vy, vz])
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const x = i * 0.02 - 0.09,
        y = j * 0.02 - 1.99,
        far = Math.min(x, SIZE.w - x, y, SIZE.l - y)
      data[10 + i * ny + j] = Math.max(0, Math.min(255, 64 + 100 * far))
    }
  return data
}

/** `[meta, files]` for testRoom(). */
export async function boxRoom() {
  const light = Array.from({ length: 4 }, () => [0.4, 0.4, 0.4, ...Array(9).fill(0.02)]),
    seat = { facing: 180, sides: [-57, 57], back: 0, feet: 0.35, toe: 0.1, lean: 0.2 }
  const meta = {
    size: SIZE,
    start: [1.6, 1.2, -0.9, -0.35],
    overview: { target: [1.5, 2, 0.7], offset: [-3, -2.9, 4.1], fov: 40 },
    views: [
      {
        key: 'door',
        name: ['От двери', 'From the door'],
        at: [0.6, 0.2, 1.5],
        look: [1.4, 2.6, 0.8],
        fov: 62,
      },
    ],
    probes: { x: [0.5, 2.5], y: [0.5, 3.5], z: 0, day: light, night: light, gold: light },
    seats: {
      pc: {
        ...seat,
        axis: [1.05, 2],
        now: 150,
        hip: 0.53,
        sink: 0.05,
        hands: [
          [0.67, 1.9, 0.8],
          [0.67, 2.2, 0.8],
        ],
        look: [0.3, 2, 1],
      },
      diary: {
        ...seat,
        axis: [1.7, 3.2],
        facing: 90,
        sides: [180],
        hip: 0.59,
        hands: [
          [1.6, 3.6, 0.8],
          [1.8, 3.6, 0.8],
        ],
        look: [1.7, 3.7, 0.8],
      },
    },
    book: { at: [1.7, 3.7, 0.76], turn: 0, size: [0.152, 0.206], thick: 0.03 },
  }
  const files = { room: await furniture(), hero: await figure(), folds: png(0), nav: floor() }
  for (const time of ['day', 'night', 'gold']) {
    files[`pano_${time}`] = panorama()
    for (const atlas of ['furn', 'prop', 'shell', 'win']) files[`lm_${atlas}_${time}`] = png(150)
  }
  return [meta, files]
}
