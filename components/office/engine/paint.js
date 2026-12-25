// Draws the office. Art: Pixel Agents (MIT); see components/vendor/LICENSES.md.
import places from './atlas.json'
import { DOWN, LEFT, RIGHT, TILE, UP } from './plan.js'
import { isSitting } from './life.js'

// [hue, saturation, how light a middle grey becomes, contrast]
const COLORS = {
  light: {
    '.': [30, 34, 0.75, 0.32],
    ',': [186, 20, 0.79, 0.4],
    ':': [36, 12, 0.76, 0.3],
    '#': [34, 14, 0.8, 0.62],
    shade: null,
  },
  dark: {
    '.': [22, 24, 0.36, 0.36],
    ',': [215, 20, 0.33, 0.4],
    ':': [220, 8, 0.36, 0.3],
    '#': [222, 16, 0.3, 0.42],
    shade: '#b9bfd6',
  },
}
const FLOORS = { '.': 'floor_planks', ',': 'floor_plain', ':': 'floor_checker' }
const STATE_COLORS = { working: '#30b65a', waiting: '#ff9f0a', idle: '#8e8e93' }
const AI_LOGOS = {
  claude: ['/ai/claude.svg', '#d97757'],
  codex: ['/ai/codex.svg', '#5b6cff'],
  gemini: ['/ai/gemini.svg', '#3186ff'],
}

const canvasOf = (width, height) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}
const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = src
  })

let art
/** The picture file and the logos, loaded once. A missing logo is not a reason to show nothing. */
export function loadArt() {
  art ??= Promise.all([
    loadImage('/office/atlas.png'),
    Promise.all(
      Object.entries(AI_LOGOS).map(async ([ai, [src, color]]) => {
        const image = await loadImage(src).catch(() => null)
        return [ai, image && painted(image, color)]
      }),
    ),
  ]).then(([atlas, logos]) => ({ atlas, logos: Object.fromEntries(logos) }))
  art.catch(() => (art = undefined))
  return art
}
function painted(image, color) {
  const canvas = canvasOf(96, 96),
    ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0, 96, 96)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 96, 96)
  return canvas
}

function hslToRgb(h, s, l) {
  const a = s * Math.min(l, 1 - l),
    channel = (n) => {
      const k = (n + h / 30) % 12
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
    }
  return [channel(0), channel(8), channel(4)]
}
/** Floors and walls are drawn in grey; the theme gives them their colour. */
function colored(atlas, name, [hue, saturation, light, contrast]) {
  const [x, y, w, h] = places[name],
    canvas = canvasOf(w, h),
    ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(atlas, x, y, w, h, 0, 0, w, h)
  const image = ctx.getImageData(0, 0, w, h),
    data = image.data
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const grey = (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) / 255
    const l = Math.max(0.05, Math.min(0.97, light + (grey - 0.64) * contrast))
    ;[data[i], data[i + 1], data[i + 2]] = hslToRgb(hue, saturation / 100, l)
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

/** Everything that never moves, prepared once for a plan and a theme. */
export function prepare({ atlas }, plan, theme) {
  const colors = COLORS[theme] || COLORS.light,
    floor = canvasOf(plan.width * TILE, plan.height * TILE),
    ctx = floor.getContext('2d'),
    tiles = Object.fromEntries(
      Object.entries(FLOORS).map(([key, name]) => [key, colored(atlas, name, colors[key])]),
    ),
    wall = colored(atlas, 'wall', colors['#']),
    items = []
  const isWall = (c, r) => plan.rows[r]?.[c] === '#'
  plan.rows.forEach((row, r) => {
    for (let c = 0; c < plan.width; c++) {
      if (row[c] !== '#') {
        ctx.drawImage(tiles[row[c]], c * TILE, r * TILE)
        continue
      }
      // row 0 is only the upper half of the back wall
      if (!r) continue
      const mask =
        (r > 1 && isWall(c, r - 1) ? 1 : 0) +
        (isWall(c + 1, r) ? 2 : 0) +
        (isWall(c, r + 1) || r === plan.height - 1 ? 4 : 0) +
        (isWall(c - 1, r) ? 8 : 0)
      items.push({
        image: wall,
        from: [(mask % 4) * TILE, Math.floor(mask / 4) * 32, TILE, 32],
        x: c * TILE,
        y: (r - 1) * TILE,
        z: (r + 1) * TILE,
      })
    }
  })
  // the floor under a wall that a wall piece does not cover to its edges
  for (const item of plan.items) items.push({ image: atlas, ...item })
  items.sort((a, b) => a.z - b.z)
  return { floor, items, shade: colors.shade }
}

const WALK = [0, 1, 2, 1]
const PERSON_ROW = { [DOWN]: 0, [UP]: 1, [RIGHT]: 2, [LEFT]: 2 }

function personFrame(person) {
  if (person.path.length) return WALK[Math.floor(person.time * 7) % 4]
  const beat = Math.floor(person.time * (person.action === 'read' ? 1.4 : 4)) % 2
  if (person.state === 'working') return (person.action === 'read' ? 5 : 3) + beat
  return isSitting(person) ? 3 : 1
}

function drawSprite(ctx, image, [sx, sy, w, h], x, y, flip) {
  if (!flip) {
    ctx.drawImage(image, sx, sy, w, h, x, y, w, h)
    return
  }
  ctx.save()
  ctx.translate(x + w, y)
  ctx.scale(-1, 1)
  ctx.drawImage(image, sx, sy, w, h, 0, 0, w, h)
  ctx.restore()
}

function itemPlace(item, busy, time) {
  if (item.from) return item.from
  if (item.sprite === 'pc_front')
    return places[
      busy.has(item.seat) ? 'pc_front_on_' + (1 + (Math.floor(time * 3) % 3)) : 'pc_front_off'
    ]
  return places[item.sprite]
}

/** Where a person's head is, in pixels of the plan. */
export const headOf = (person) => ({
  x: person.x,
  y: person.y - 29 + (isSitting(person) ? 6 : 0),
})

export function personAt(life, x, y) {
  const near = [...life.people.values()].filter((person) => {
    const head = headOf(person)
    return Math.abs(head.x - x) <= 9 && y >= head.y - 16 && y <= head.y + 30
  })
  return near.sort((a, b) => b.y - a.y)[0] ?? null
}

/** One frame. `scale` is the number of canvas pixels in one pixel of the art. */
export function paint(ctx, { art, scene, life, plan, scale, left, time, selected, badge }) {
  ctx.setTransform(scale, 0, 0, scale, left, 0)
  ctx.imageSmoothingEnabled = false
  ctx.globalCompositeOperation = 'source-over'
  ctx.drawImage(scene.floor, 0, 0)

  const busy = new Set()
  for (const person of life.people.values())
    if (person.desk && !person.path.length && person.state === 'working')
      busy.add(plan.seats.indexOf(person.desk))

  const moving = [...life.people.values()].map((person) => ({ person, z: person.y + 8.5 }))
  moving.push({ cat: life.cat, z: life.cat.y + 6 })
  moving.sort((a, b) => a.z - b.z)
  let next = 0
  const drawMoving = (limit) => {
    for (; next < moving.length && moving[next].z <= limit; next++) {
      const { person, cat } = moving[next]
      if (cat) drawCat(ctx, art.atlas, cat)
      else drawPerson(ctx, art.atlas, person)
    }
  }
  for (const item of scene.items) {
    drawMoving(item.z)
    drawSprite(ctx, item.image, itemPlace(item, busy, time), item.x, item.y, item.flip)
  }
  drawMoving(Infinity)

  if (scene.shade) {
    // evening: the room is dimmer, the screens in use light it
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = scene.shade
    ctx.fillRect(0, 0, plan.width * TILE, plan.height * TILE)
    ctx.globalCompositeOperation = 'lighter'
    for (const index of busy) {
      const seat = plan.seats[index],
        side = seat.dir === RIGHT ? 1 : seat.dir === LEFT ? -1 : 0,
        x = (seat.c + 0.5 + side * 1.2) * TILE,
        y = (seat.r + (side ? -0.2 : -1.2)) * TILE,
        glow = ctx.createRadialGradient(x, y, 2, x, y, 30)
      glow.addColorStop(0, 'rgba(110,215,170,.24)')
      glow.addColorStop(1, 'rgba(110,215,170,0)')
      ctx.fillStyle = glow
      ctx.fillRect(x - 30, y - 30, 60, 60)
    }
    ctx.globalCompositeOperation = 'source-over'
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0)
  if (left) {
    // the side walls go on to the edges of the canvas
    const { canvas } = ctx,
      inside = left + (TILE / 2) * scale
    for (const [from, to] of [
      [inside, 0],
      [canvas.width - inside, canvas.width - inside],
    ])
      ctx.drawImage(canvas, Math.round(from), 0, 1, canvas.height, to, 0, inside, canvas.height)
    ctx.translate(left, 0)
  }
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  for (const { person } of moving)
    if (person)
      drawBadge(ctx, art.logos[person.ai], person, {
        scale,
        size: badge,
        time,
        still: life.still,
        selected: person.id === selected,
      })
}

function drawPerson(ctx, atlas, person) {
  const [x, y] = places['person_' + person.look],
    top = Math.round(person.y) - 32 + (isSitting(person) ? 6 : 0) + (person.path.length ? 4 : 0)
  ctx.globalAlpha = person.alpha
  drawSprite(
    ctx,
    atlas,
    [x + personFrame(person) * 16, y + PERSON_ROW[person.dir] * 32, 16, 32],
    Math.round(person.x) - 8,
    top,
    person.dir === LEFT,
  )
  ctx.globalAlpha = 1
}

function drawCat(ctx, atlas, cat) {
  const [x, y] = places.cat,
    walking = cat.path.length > 0,
    side = cat.dir === LEFT || cat.dir === RIGHT,
    frame = walking ? WALK[Math.floor(cat.time * 6) % 4] : 3 + (Math.floor(cat.time * 1.2) % 3),
    left = Math.round(cat.x),
    top = Math.round(cat.y) - 26
  if (side && walking)
    drawSprite(ctx, atlas, [x + frame * 32, y + 64, 32, 32], left - 16, top, cat.dir === LEFT)
  else
    drawSprite(ctx, atlas, [x + frame * 16, y + (cat.dir === UP ? 32 : 0), 16, 32], left - 8, top)
}

/** Which AI it is (the logo) and what state it is in (the ring), above the head. */
function drawBadge(ctx, logo, person, { scale, size, time, still, selected }) {
  const head = headOf(person),
    waiting = person.state === 'waiting' && !person.path.length,
    bounce = waiting && !still ? Math.abs(Math.sin(time * 3)) * size * 0.22 : 0,
    r = (size / 2) * (selected ? 1.25 : 1),
    // at a desk by the wall the badge stands next to the head and leaves the screen visible
    aside = person.desk?.dir === UP && !person.path.length,
    x = head.x * scale + (aside ? 9 * scale + r : 0),
    y = head.y * scale - bounce + (aside ? 7 * scale : -r)
  ctx.globalAlpha = person.alpha
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = '#fff'
  ctx.fill()
  ctx.lineWidth = r * 0.24
  ctx.strokeStyle = STATE_COLORS[person.state]
  ctx.stroke()
  if (logo) ctx.drawImage(logo, x - r * 0.62, y - r * 0.62, r * 1.24, r * 1.24)
  else {
    ctx.beginPath()
    ctx.arc(x, y, r * 0.3, 0, Math.PI * 2)
    ctx.fillStyle = STATE_COLORS[person.state]
    ctx.fill()
  }
  ctx.globalAlpha = 1
}
