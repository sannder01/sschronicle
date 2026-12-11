'use client'
// Pictures for documents: decoded locally, metadata dropped, bounded in size, stored as a
// data URL inside the document (no foreign URLs, no separate storage).
import { DOC_LIMITS } from '@/lib/learning-docs/format.mjs'

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const FILE_BYTES = 25 * 1024 * 1024
const MAX_SIDE = 1800
const TARGET_CHARS = 420000 // data URL length, under DOC_LIMITS.imageSrc

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('IMAGE_DECODE'))
    image.src = src
  })
}
const readAsDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('IMAGE_DECODE'))
    reader.readAsDataURL(blob)
  })

/** File or Blob → { src, width, height }. Throws Error('IMAGE_TYPE' | 'IMAGE_SIZE' | 'IMAGE_DECODE'). */
export async function prepareImage(blob) {
  if (!IMAGE_TYPES.includes(blob.type)) throw new Error('IMAGE_TYPE')
  if (!blob.size || blob.size > FILE_BYTES) throw new Error('IMAGE_SIZE')
  const url = URL.createObjectURL(blob)
  try {
    const image = await loadImage(url)
    const w = image.naturalWidth,
      h = image.naturalHeight
    if (!w || !h || w * h > 50_000_000) throw new Error('IMAGE_SIZE')
    // Small pictures (screenshots, diagrams) stay as they are: no blur from re-encoding.
    if (
      blob.type !== 'image/gif' &&
      Math.max(w, h) <= MAX_SIDE &&
      blob.size * 1.37 < TARGET_CHARS * 0.7
    ) {
      const src = await readAsDataUrl(blob)
      if (src.length <= TARGET_CHARS) return { src, width: w, height: h }
    }
    return encode(image, w, h, blob.type === 'image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Any data URL (from Word) → bounded data URL, or null if the browser cannot draw it (EMF/WMF). */
export async function prepareDataUrl(dataUrl) {
  try {
    const image = await loadImage(dataUrl)
    const w = image.naturalWidth,
      h = image.naturalHeight
    if (!w || !h) return null
    if (
      /^data:image\/(png|jpeg|webp);base64,/.test(dataUrl) &&
      dataUrl.length <= TARGET_CHARS &&
      Math.max(w, h) <= MAX_SIDE
    )
      return dataUrl
    return encode(image, w, h, dataUrl.startsWith('data:image/png')).src
  } catch {
    return null
  }
}

function encode(image, w, h, wasPng) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('IMAGE_DECODE')
  let side = MAX_SIDE
  while (side >= 300) {
    const scale = Math.min(1, side / Math.max(w, h))
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    // Screenshots compress better as WebP; photos as JPEG. Try the better one first.
    const formats = wasPng ? ['image/webp', 'image/jpeg'] : ['image/jpeg']
    for (const type of formats)
      for (const quality of [0.88, 0.76, 0.62]) {
        const src = canvas.toDataURL(type, quality)
        if (!src.startsWith('data:' + type)) continue
        if (src.length <= Math.min(TARGET_CHARS, DOC_LIMITS.imageSrc))
          return { src, width: canvas.width, height: canvas.height }
      }
    side = Math.floor(side * 0.75)
  }
  throw new Error('IMAGE_SIZE')
}

export function imageFiles(transfer) {
  return [...(transfer?.files || [])].filter((f) => f.type.startsWith('image/'))
}

export function countImages(node) {
  if (!node) return 0
  return (
    (node.type === 'image' ? 1 : 0) + (node.content || []).reduce((n, c) => n + countImages(c), 0)
  )
}
