'use client'
// Pictures for a document: read on this device, without the place and the camera written in them, small enough to be kept inside.
import { DOC_LIMITS } from '@/lib/learning-docs/format.mjs'

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const FILE_BYTES = 25 * 1024 * 1024
const SIDE = 1800
const CHARS = Math.min(420000, DOC_LIMITS.imageSrc)

const decode = (src) =>
  new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('IMAGE_DECODE'))
    image.src = src
  })
const read = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('IMAGE_DECODE'))
    reader.readAsDataURL(blob)
  })

function encode(image, w, h, drawn) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('IMAGE_DECODE')
  for (let side = SIDE; side >= 300; side = Math.floor(side * 0.75)) {
    const k = Math.min(1, side / Math.max(w, h))
    canvas.width = Math.max(1, Math.round(w * k))
    canvas.height = Math.max(1, Math.round(h * k))
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    // screenshots are smaller as WebP, photos as JPEG
    for (const type of drawn ? ['image/webp', 'image/jpeg'] : ['image/jpeg'])
      for (const quality of [0.88, 0.76, 0.62]) {
        const src = canvas.toDataURL(type, quality)
        if (src.startsWith(`data:${type}`) && src.length <= CHARS) return { src, width: canvas.width, height: canvas.height }
      }
  }
  throw new Error('IMAGE_SIZE')
}

/** A file → { src, width, height }. Throws Error('IMAGE_TYPE' | 'IMAGE_SIZE' | 'IMAGE_DECODE'). */
export async function prepareImage(blob) {
  if (!IMAGE_TYPES.includes(blob.type)) throw new Error('IMAGE_TYPE')
  if (!blob.size || blob.size > FILE_BYTES) throw new Error('IMAGE_SIZE')
  const url = URL.createObjectURL(blob)
  try {
    const image = await decode(url)
    const { naturalWidth: w, naturalHeight: h } = image
    if (!w || !h || w * h > 50e6) throw new Error('IMAGE_SIZE')
    // a small drawing or a screenshot stays exactly as it is
    if (blob.type !== 'image/gif' && Math.max(w, h) <= SIDE && blob.size * 1.37 < CHARS * 0.7) {
      const src = await read(blob)
      if (src.length <= CHARS) return { src, width: w, height: h }
    }
    return encode(image, w, h, blob.type === 'image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** A picture out of a Word file → a bounded one, or null when the browser cannot draw it. */
export async function prepareDataUrl(url) {
  try {
    const image = await decode(url)
    const { naturalWidth: w, naturalHeight: h } = image
    if (!w || !h) return null
    if (/^data:image\/(png|jpeg|webp);base64,/.test(url) && url.length <= CHARS && Math.max(w, h) <= SIDE) return url
    return encode(image, w, h, url.startsWith('data:image/png')).src
  } catch {
    return null
  }
}

export const imageFiles = (transfer) => [...(transfer?.files ?? [])].filter((f) => f.type.startsWith('image/'))
export const countImages = (node) => (!node ? 0 : (node.type === 'image' ? 1 : 0) + (node.content ?? []).reduce((n, child) => n + countImages(child), 0))
