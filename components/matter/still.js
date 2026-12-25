// No WebGL: the same form as one still picture on an ordinary canvas.
import { turn } from './forms/builder.js'

const FACES = [
  [1, 0, 0, [1, 3, 7, 5]],
  [-1, 0, 0, [0, 4, 6, 2]],
  [0, 1, 0, [2, 6, 7, 3]],
  [0, -1, 0, [0, 1, 5, 4]],
  [0, 0, 1, [4, 5, 7, 6]],
  [0, 0, -1, [0, 2, 3, 1]],
]
const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

/** Draws `form` into the stage of a canvas that covers width by height CSS pixels. */
export function drawStill(canvas, form, look, stage, width, height) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2),
    c = canvas.getContext('2d')
  if (!c) return
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.clearRect(0, 0, width, height)
  const { yaw = 0.6, pitch = 0.4 } = form.view || {},
    n = Math.min(form.used, form.count),
    forward = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)],
    right = [Math.cos(yaw), 0, -Math.sin(yaw)],
    up = [
      forward[1] * right[2] - forward[2] * right[1],
      forward[2] * right[0] - forward[0] * right[2],
      forward[0] * right[1] - forward[1] * right[0],
    ],
    dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z
  const base = rgb(look.base),
    ink = rgb(look.ink),
    accent = rgb(look.accent),
    own = look.own.map(rgb),
    size = Math.hypot(...look.dir),
    sun = look.dir.map((v) => v / size)
  const colour = (tone) =>
    tone > 9.5
      ? own[Math.floor(tone - 10 + 0.01)]
      : tone < 0
        ? blend(base, ink, Math.min(1, -tone))
        : blend(base, accent, Math.min(1, tone))
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity
  const cubes = []
  for (let i = 0; i < n; i++) {
    const k = i * 4
    if (form.scl[k] <= 0) continue
    const p = [form.pos[k], form.pos[k + 1], form.pos[k + 2]],
      x = dot(right, ...p),
      y = dot(up, ...p)
    if (i < (form.fitTo || n)) {
      x0 = Math.min(x0, x - 1)
      x1 = Math.max(x1, x + 1)
      y0 = Math.min(y0, y - 1)
      y1 = Math.max(y1, y + 1)
    }
    cubes.push({ i, x, y, z: dot(forward, ...p) })
  }
  if (!cubes.length) return
  const scale = Math.min(stage.w / (x1 - x0), stage.h / (y1 - y0)),
    ox = stage.x + stage.w / 2 - ((x0 + x1) / 2) * scale,
    oy = stage.y + stage.h / 2 + ((y0 + y1) / 2) * scale
  cubes.sort((a, b) => a.z - b.z)
  for (const { i, x, y } of cubes) {
    const k = i * 4,
      q = [form.rot[k], form.rot[k + 1], form.rot[k + 2], form.rot[k + 3]],
      half = [form.scl[k] / 2, form.scl[k + 1] / 2, form.scl[k + 2] / 2],
      tint = colour(form.pos[k + 3]),
      open = 0.5 + 0.5 * form.scl[k + 3]
    const corners = Array.from({ length: 8 }, (_, at) => {
      const v = turn(
        q,
        (at & 1 ? 1 : -1) * half[0],
        (at & 2 ? 1 : -1) * half[1],
        (at & 4 ? 1 : -1) * half[2],
      )
      return [ox + (x + dot(right, ...v)) * scale, oy - (y + dot(up, ...v)) * scale]
    })
    for (const [a, b, d, at] of FACES) {
      const normal = turn(q, a, b, d)
      if (dot(forward, ...normal) <= 0) continue
      const lit = (0.55 + 0.45 * Math.max(0, dot(sun, ...normal)) + 0.12 * normal[1]) * open
      c.fillStyle = `rgb(${tint.map((v) => Math.round(Math.min(255, v * lit))).join(' ')})`
      c.beginPath()
      at.forEach((corner, step) =>
        step ? c.lineTo(...corners[corner]) : c.moveTo(...corners[corner]),
      )
      c.closePath()
      c.fill()
    }
  }
}
