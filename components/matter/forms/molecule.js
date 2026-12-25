import { along, Builder, clamp, euler, random, turn, TONE } from './builder.js'

// The board is a flat map the size of a square WORLD units wide; the scene shows exactly that
// square, so every atom stands under the dot the page drew for it (see ../board.js).
export const WORLD = 4000
const UNIT = 7
const BALLS = [0.5, 1.1, 1.5, 1.8, 2.3, 2.6].map((r) => {
  const ball = []
  for (let x = -3; x <= 3; x++)
    for (let y = -3; y <= 3; y++)
      for (let z = -3; z <= 3; z++) if (Math.hypot(x, y, z) <= r) ball.push([x, y, z])
  return { r: Math.max(r, 0.8), ball }
})

/** atoms: [{ id, x, y, r, folder, done, hot }] in the units of the map, bonds: [[id, id]] */
export default function molecule(count, { atoms = [], bonds = [], width = 1 } = {}) {
  const rand = random(5),
    build = new Builder(count),
    at = new Map(atoms.map((atom) => [atom.id, atom])),
    folders = atoms.filter((atom) => atom.folder).length,
    room = count - bonds.length - 12
  // the richest balls that the number of cubes allows
  let small = 2,
    big = 5
  while (
    big > 1 &&
    folders * BALLS[big].ball.length + (atoms.length - folders) * BALLS[small].ball.length > room
  ) {
    if (small > 0) small--
    big--
  }
  for (const { id, x, y, r, folder, done, hot } of atoms) {
    const { ball, r: cubes } = BALLS[folder ? big : done ? 0 : small],
      cell = (r * (folder ? 2.2 : 2.5)) / UNIT / (cubes + 0.35),
      q = euler(rand() * 0.7, rand() * 1.5, rand() * 0.7),
      from = rand() * 0.6
    for (const [a, b, c] of ball) {
      const [px, py, pz] = turn(q, a * cell, b * cell, c * cell)
      build.add(x / UNIT + px, -y / UNIT + py, pz, {
        s: cell * 0.95,
        q,
        tone: folder ? TONE.ACCENT : hot ? 0.6 : done ? -0.3 : 0,
        group: id,
        delay: from,
        shade: 0.95,
      })
    }
  }
  for (const [from, to] of bonds) {
    const a = at.get(from),
      b = at.get(to)
    if (!a || !b) continue
    const dx = (b.x - a.x) / UNIT,
      dy = -(b.y - a.y) / UNIT,
      long = Math.hypot(dx, dy)
    build.add((a.x + b.x) / 2 / UNIT, -(a.y + b.y) / 2 / UNIT, 0, {
      s: [Math.max(0.1, long), 0.3 * width, 0.3 * width],
      q: along(dx, dy, 0),
      tone: 0,
      shade: 0.8,
      // a bond keeps its own bar while the board moves
      group: 1e6 + ((from * 7919 + to) % 9e5),
      delay: clamp(0.4 + rand() * 0.4),
    })
  }
  if (!build.size) build.add(0, 0, 0, { s: 0.01 })
  return build.finish({
    view: { yaw: 0, pitch: 0, fov: 14, pad: 1, at: [0, 0, 0], window: WORLD / UNIT, sway: 0 },
    pickMove: [0, 0, 14],
    live: { kind: 'none', amount: 0 },
  })
}
