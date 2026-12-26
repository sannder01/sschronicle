import { DataTexture, LinearFilter } from 'three'

const W = 336
const H = 189

/** Where and how the paint moves: R and G stream, B sways from side to side, A burns. 127 is still. */
export class FlowMap {
  constructor(plate) {
    this.plate = plate
    this.parts = new Set()
    this.texture = new DataTexture(new Uint8Array(W * H * 4).fill(127), W, H)
    this.texture.minFilter = this.texture.magFilter = LinearFilter
    this.texture.needsUpdate = true
  }

  /**
   * part: { poly: [[x, y], ...], soft: picture pixels of the soft edge, and one or more of
   *   stream: [x, y] in -1..1   water, smoke, clouds
   *   sway: -1..1               cloth, leaves, hanging things; `pin` 'top' or 'bottom' keeps that edge still
   *   burn: 0..1                a painted flame comes alive, 1 for a hearth, 0.2 for a candle }
   */
  add(part) {
    this.parts.add(part)
    this.later()
    return () => {
      this.parts.delete(part)
      this.later()
    }
  }

  later() {
    if (this.waiting) return
    this.waiting = true
    queueMicrotask(() => {
      this.waiting = false
      this.draw()
    })
  }

  draw() {
    const field = new Float32Array(W * H * 4)
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const context = canvas.getContext('2d', { willReadFrequently: true })
    const kx = W / this.plate.w
    const ky = H / this.plate.h
    for (const { poly, stream = [0, 0], sway = 0, burn = 0, soft = 30, pin } of this.parts) {
      context.fillStyle = '#000'
      context.fillRect(0, 0, W, H)
      context.fillStyle = '#fff'
      context.beginPath()
      for (const [x, y] of poly) context.lineTo(x * kx, y * ky)
      context.fill()
      const mask = blur(context.getImageData(0, 0, W, H).data, Math.max(1, Math.round(soft * kx)))
      const ys = poly.map((p) => p[1] * ky)
      const top = Math.min(...ys)
      const tall = Math.max(...ys) - top || 1
      for (let y = 0; y < H; y++) {
        const down = Math.min(1, Math.max(0, (y - top) / tall))
        const free = pin === 'top' ? down : pin === 'bottom' ? 1 - down : 1
        for (let x = 0; x < W; x++) {
          const i = y * W + x
          const m = mask[i]
          if (!m) continue
          field[i * 4] += stream[0] * m
          field[i * 4 + 1] += stream[1] * m
          field[i * 4 + 2] += sway * m * free
          field[i * 4 + 3] += burn * m * Math.max(0.05, Math.min(1, 1.6 * (1 - down) - 0.1))
        }
      }
    }
    const out = this.texture.image.data
    for (let i = 0; i < field.length; i++) out[i] = 127 + Math.round(Math.max(-1, Math.min(1, field[i])) * 127)
    this.texture.needsUpdate = true
  }
}

/** Soft edges: two passes of a box blur over the red channel. */
function blur(data, r) {
  let a = new Float32Array(W * H)
  for (let i = 0; i < a.length; i++) a[i] = data[i * 4] / 255
  for (let pass = 0; pass < 2; pass++) {
    const b = new Float32Array(W * H)
    const c = new Float32Array(W * H)
    for (let y = 0; y < H; y++) {
      let sum = 0
      for (let x = -r; x < W; x++) {
        if (x + r < W) sum += a[y * W + x + r]
        if (x - r - 1 >= 0) sum -= a[y * W + x - r - 1]
        if (x >= 0) b[y * W + x] = sum / (2 * r + 1)
      }
    }
    for (let x = 0; x < W; x++) {
      let sum = 0
      for (let y = -r; y < H; y++) {
        if (y + r < H) sum += b[(y + r) * W + x]
        if (y - r - 1 >= 0) sum -= b[(y - r - 1) * W + x]
        if (y >= 0) c[y * W + x] = sum / (2 * r + 1)
      }
    }
    a = c
  }
  return a
}
