import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  NoColorSpace,
  Texture,
} from 'three'

export const ART = '/world/art/'

const options = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }

async function bitmap(url) {
  let response
  try {
    response = await fetch(url)
  } catch {
    await new Promise((r) => setTimeout(r, 250))
    response = await fetch(url)
  }
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  const blob = await response.blob()
  try {
    return await createImageBitmap(blob, options)
  } catch {
    // browsers that cannot decode this format in createImageBitmap can still do it in <img>
    const image = new Image()
    const address = URL.createObjectURL(blob)
    image.src = address
    try {
      await image.decode()
      return image
    } finally {
      URL.revokeObjectURL(address)
    }
  }
}

function texture(source, { mip = true, sharp = false } = {}) {
  const t = new Texture(source)
  t.flipY = false
  t.colorSpace = NoColorSpace
  t.premultiplyAlpha = false
  t.generateMipmaps = mip
  t.magFilter = sharp ? NearestFilter : LinearFilter
  t.minFilter = sharp ? NearestFilter : mip ? LinearMipmapLinearFilter : LinearFilter
  t.anisotropy = mip ? 4 : 1
  t.needsUpdate = true
  return t
}

/** One small texture instead of a picture that is still on its way. */
export function dot(r = 0, g = 0, b = 0, a = 255) {
  const t = new DataTexture(new Uint8Array([r, g, b, a]), 1, 1)
  t.needsUpdate = true
  return t
}

/**
 * Pictures by address, shared between places. A picture nobody uses any more stays for a while,
 * because people go back and forth, and then leaves the video memory.
 */
export class Shelf {
  constructor(renderer, keep = 14) {
    this.renderer = renderer
    this.keep = keep
    this.items = new Map()
  }

  take(url, how) {
    let item = this.items.get(url)
    if (!item) {
      item = { users: 0, at: 0, value: null }
      item.promise = bitmap(url).then(
        (source) => {
          item.value = texture(source, how)
          // the copy in video memory is enough
          item.value.onUpdate = () => {
            source.close?.()
            item.value.onUpdate = null
          }
          this.renderer.initTexture(item.value)
          return item.value
        },
        (error) => {
          this.items.delete(url)
          throw error
        },
      )
      this.items.set(url, item)
    }
    item.users++
    item.at = performance.now()
    return item.promise
  }

  give(url) {
    const item = this.items.get(url)
    if (!item) return
    item.users = Math.max(0, item.users - 1)
    this.sweep()
  }

  sweep() {
    const idle = [...this.items].filter(([, i]) => !i.users && i.value).sort((a, b) => a[1].at - b[1].at)
    for (const [url, item] of idle.slice(0, Math.max(0, idle.length - this.keep))) {
      item.value.dispose()
      this.items.delete(url)
    }
  }

  clear() {
    for (const [, item] of this.items) item.value?.dispose()
    this.items.clear()
  }
}

/** Distances of a painting on the processor side: things are placed by them. */
const grids = new Map()
export function loadGrid(base) {
  if (!grids.has(base)) {
    const load = (async () => {
      const source = await bitmap(`${ART}${base}-g.webp`)
      const { width: w, height: h } = source
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.drawImage(source, 0, 0)
      const data = context.getImageData(0, 0, w, h).data
      const pair = new Uint8Array(w * h * 4)
      pair.set(data)
      source.close?.()
      const map = new DataTexture(pair, w, h)
      map.minFilter = map.magFilter = NearestFilter
      map.needsUpdate = true
      return { w, h, data: pair, map }
    })()
    load.catch(() => grids.delete(base))
    grids.set(base, load)
  }
  return grids.get(base)
}

/** Fetches the first pictures of a place ahead of time, so its door opens at once. */
export function warm(names) {
  for (const name of names)
    for (const file of [`${name}-s.avif`, `${name}-n.webp`, `${name}-g.webp`])
      fetch(ART + file, { priority: 'low' }).catch(() => {})
}
