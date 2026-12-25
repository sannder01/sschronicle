// Two floor plans of the same office: side by side for wide screens, one above the other for
// phones. `#` wall, `.` work room, `,` lounge, `:` kitchen. One letter is one 16-pixel tile.
// A wall is two tiles tall, so it also covers the row above itself.
export const TILE = 16
export const UP = 'up',
  DOWN = 'down',
  LEFT = 'left',
  RIGHT = 'right'

const repeat = (text, count) => Array.from({ length: count }, () => text)
const WIDE = [
  '#'.repeat(36),
  '#'.repeat(36),
  ...repeat('#' + '.'.repeat(20) + '#' + ','.repeat(13) + '#', 4),
  ...repeat('#' + '.'.repeat(20) + '.' + ','.repeat(13) + '#', 3),
  '#' + '.'.repeat(20) + '#' + ','.repeat(13) + '#',
  ...repeat('#' + '.'.repeat(20) + '#' + ','.repeat(7) + ':'.repeat(6) + '#', 3),
]
const TALL = [
  '#'.repeat(14),
  '#'.repeat(14),
  ...repeat('#' + '.'.repeat(12) + '#', 10),
  '#'.repeat(6) + '..' + '#'.repeat(6),
  ...repeat('#' + ','.repeat(12) + '#', 5),
  ...repeat('#' + ','.repeat(6) + ':'.repeat(6) + '#', 4),
]

function builder(rows) {
  const plan = {
    rows,
    width: rows[0].length,
    height: rows.length,
    items: [],
    seats: [],
    rests: [],
    blocked: new Set(),
  }
  const block = (c, r, w, h) => {
    for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) plan.blocked.add(x + ',' + y)
  }
  /** `z` orders items by their foot, `lift` puts one over the furniture it stands on. */
  const put = (sprite, c, r, options = {}) => {
    const {
      w = 1,
      h = 1,
      down = 0,
      lift = 0,
      flip = false,
      solid = true,
      z = r + h,
      seat,
    } = options
    plan.items.push({ sprite, x: c * TILE, y: r * TILE + down, z: z * TILE + lift, flip, seat })
    if (solid) block(c, r, w, h)
  }
  const tools = {
    plan,
    put,
    onWall: (sprite, c, r, w = 1) => put(sprite, c, r - 1, { w, h: 2, lift: 0.5, solid: false }),
    /** A desk against the wall: the person sits with their back to us, the screen is visible. */
    desk(c, r) {
      const seat = plan.seats.length
      put('desk_front', c, r, { w: 3, h: 2 })
      put('pc_front', c + 1, r, { h: 2, lift: 0.5, solid: false, seat })
      put('cushioned_bench', c + 1, r + 2, { solid: false, z: r + 2 })
      plan.seats.push({ c: c + 1, r: r + 2, dir: UP })
    },
    /** A table for four with a screen for each. */
    table(c, r) {
      put('table_front', c, r, { w: 3, h: 4 })
      for (const row of [r, r + 2]) {
        put('pc_side', c, row, { h: 2, z: r + 4, lift: 0.5, solid: false })
        put('pc_side', c + 2, row, { h: 2, z: r + 4, lift: 0.5, solid: false, flip: true })
        put('wooden_chair_side', c - 1, row, { h: 2, z: row + 1, solid: false })
        put('wooden_chair_side', c + 3, row, { h: 2, z: row + 1, solid: false, flip: true })
        plan.seats.push({ c: c - 1, r: row + 1, dir: RIGHT }, { c: c + 3, r: row + 1, dir: LEFT })
      }
    },
    /** Four sofas around a coffee table. */
    sofas(c, r) {
      put('sofa_front', c + 1, r, { w: 2, z: r })
      put('sofa_side', c, r + 1, { h: 2, z: r + 1 })
      put('sofa_side', c + 3, r + 1, { h: 2, z: r + 1, flip: true })
      put('coffee_table', c + 1, r + 1, { w: 2, h: 2 })
      put('coffee', c + 2, r + 1, { down: 9, z: r + 3, lift: 0.5, solid: false })
      put('sofa_back', c + 1, r + 3, { w: 2, z: r + 5 })
      for (const n of [0, 1]) {
        plan.rests.push(
          { c: c + 1 + n, r, dir: DOWN, sit: true },
          { c, r: r + 1 + n, dir: RIGHT, sit: true },
          { c: c + 3, r: r + 1 + n, dir: LEFT, sit: true },
          { c: c + 1 + n, r: r + 3, dir: UP, sit: true },
        )
      }
    },
    kitchen(c, r) {
      put('small_table_front', c, r, { w: 2, h: 2 })
      put('small_table_front', c + 2, r, { w: 2, h: 2 })
      put('coffee', c, r, { down: 8, z: r + 2, lift: 0.5, solid: false })
      put('coffee', c + 3, r, { down: 8, z: r + 2, lift: 0.5, solid: false })
      put('cactus', c + 1, r - 1, { h: 2, z: r + 2, lift: 0.5, solid: false })
      plan.rests.push({ c: c + 1, r: r + 2, dir: UP }, { c: c + 3, r: r + 2, dir: UP })
    },
    stand: (c, r, dir) => plan.rests.push({ c, r, dir }),
  }
  return tools
}

function wide() {
  const o = builder(WIDE)
  for (const c of [2, 7, 12, 17]) o.desk(c, 2)
  for (const c of [3, 10, 17]) o.table(c, 7)
  o.onWall('hanging_plant', 1, 1)
  o.onWall('double_bookshelf', 4, 1, 2)
  o.onWall('whiteboard', 10, 1, 2)
  o.onWall('clock', 15, 1)
  o.onWall('small_painting', 18, 1)
  o.onWall('hanging_plant', 20, 1)
  o.put('plant', 1, 11, { h: 2 })
  o.put('bin', 7, 12)
  o.put('plant_2', 14, 11, { h: 2 })
  o.stand(10, 2, UP)

  o.onWall('double_bookshelf', 23, 1, 2)
  o.onWall('small_painting_2', 26, 1)
  o.onWall('large_painting', 28, 1, 2)
  o.onWall('small_painting', 31, 1)
  o.put('large_plant', 33, 1, { w: 2, h: 3, solid: false })
  o.plan.blocked.add('33,3').add('34,3')
  o.put('plant', 22, 11, { h: 2 })
  o.sofas(26, 4)
  o.kitchen(30, 9)
  o.stand(23, 2, UP)
  o.stand(28, 2, UP)
  o.plan.doors = [
    { c: 25, r: 13 },
    { c: 26, r: 13 },
  ]
  return o.plan
}

function tall() {
  const o = builder(TALL)
  for (const c of [2, 9]) o.desk(c, 2)
  for (const c of [2, 9]) o.table(c, 6)
  o.onWall('hanging_plant', 1, 1)
  o.onWall('double_bookshelf', 4, 1, 2)
  o.onWall('clock', 7, 1)
  o.onWall('small_painting', 9, 1)
  o.onWall('hanging_plant', 12, 1)

  o.onWall('small_painting_2', 2, 12)
  o.onWall('double_bookshelf', 9, 12, 2)
  o.put('plant_2', 12, 12, { h: 2 })
  o.put('plant', 1, 20, { h: 2 })
  o.sofas(2, 14)
  o.kitchen(8, 17)
  o.stand(9, 13, UP)
  o.plan.doors = [
    { c: 5, r: 22 },
    { c: 6, r: 22 },
  ]
  return o.plan
}

const kept = {}
/** 'wide' or 'tall'. Plans never change, so each is built once. */
export const officePlan = (kind) => (kept[kind] ??= withOrder(kind === 'tall' ? tall() : wide()))

/** Desks and table seats are taken in turn, so a few people do not crowd into one row. */
function withOrder(plan) {
  const desks = plan.seats.filter((seat) => seat.dir === UP),
    tables = plan.seats.filter((seat) => seat.dir !== UP),
    order = []
  // every third chair first: neighbours come last
  const spread = [0, 1, 2].flatMap((shift) => tables.filter((_, index) => index % 3 === shift))
  for (let n = 0; n < Math.max(desks.length, spread.length); n++)
    order.push(...[spread[n], desks[n]].filter(Boolean))
  plan.order = order
  return plan
}

export function walkable(plan, c, r) {
  const tile = plan.rows[r]?.[c]
  return tile !== undefined && tile !== '#' && !plan.blocked.has(c + ',' + r)
}

/** Shortest way over free tiles. The first and last tile may be a chair or the way out. */
export function findPath(plan, from, to) {
  const key = (c, r) => c + ',' + r,
    goal = key(to.c, to.r),
    came = new Map([[key(from.c, from.r), null]]),
    queue = [from]
  while (queue.length) {
    const at = queue.shift()
    if (at.c === to.c && at.r === to.r) {
      const path = []
      for (let step = at; step; step = came.get(key(step.c, step.r))) path.unshift(step)
      return path.slice(1)
    }
    for (const [dc, dr] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ]) {
      const next = { c: at.c + dc, r: at.r + dr },
        id = key(next.c, next.r)
      if (came.has(id) || (id !== goal && !walkable(plan, next.c, next.r))) continue
      came.set(id, at)
      queue.push(next)
    }
  }
  return null
}
