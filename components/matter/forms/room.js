import { Builder, clamp, own, random, TONE } from './builder.js'

const WIDE = 46
const DEEP = 30
const HIGH = 13
// desks in two rows, the chairs behind them: people face the open side of the room
const DESKS = [
  [-14, 1],
  [-3, 1],
  [8, 1],
  [-14, 11],
  [-3, 11],
  [8, 11],
]
const SOFA = [-20.4, -4]
// where somebody who waits for an answer stands: in front of everything
const CALLS = [
  [18, 11],
  [18, 6],
  [14, 13],
  [-20, 12.5],
  [-9, 13],
  [2.5, 13],
]
const BOSS = [15.5, -8]

/**
 * Office. A room cut open: desks, a sofa, the boss's desk. An agent is a figure of its own
 * colour: at a desk with a lit screen when it works, on the sofa when it rests, out in front
 * with a hand up when it waits for an answer.
 * agents: [{ id, state: working | waiting | idle, colour }], done: how much work has flown to
 * the crystal in the corner, focus: the agent to look at.
 */
export default function room(count, { agents = [], done = 0, focus = null } = {}) {
  const rand = random(29),
    build = new Builder(count),
    tile = count >= 3500 ? 1 : count >= 2300 ? 1.5 : 2.5,
    box = (x, y, z, s, more) => build.add(x, y, z, { s, ...more }),
    team = agents.slice(0, 12)

  // the floor and two walls
  for (let x = tile / 2 - WIDE / 2; x < WIDE / 2; x += tile)
    for (let z = tile / 2 - DEEP / 2; z < DEEP / 2; z += tile)
      box(x, -0.3, z, [tile * 0.97, 0.6, tile * 0.97], {
        shade: 0.86 + rand() * 0.06,
        delay: clamp((x + WIDE / 2) / WIDE) * 0.4,
      })
  const brick = Math.max(1.5, tile)
  for (let y = brick / 2; y < HIGH; y += brick) {
    for (let x = brick / 2 - WIDE / 2; x < WIDE / 2; x += brick) {
      // a window over the boss's desk
      if (x > 6 && x < 20 && y > 4.6 && y < 10.6) continue
      box(x, y, -DEEP / 2 - 0.4, [brick * 0.97, brick * 0.97, 0.8], { shade: 0.94 })
    }
    for (let z = brick / 2 - DEEP / 2; z < DEEP / 2 - 9; z += brick)
      box(-WIDE / 2 - 0.4, y, z, [0.8, brick * 0.97, brick * 0.97], { shade: 0.94 })
  }

  const desk = (x, z, w, lit, more = {}) => {
    for (let i = 0; i < w; i++)
      for (let k = 0; k < 2; k++)
        box(x - (w - 1) / 2 + i, 3.1, z + k * 1.6 - 0.8, [0.98, 0.5, 1.56], more)
    for (const side of [-1, 1])
      box(x + side * (w / 2 - 0.4), 1.4, z, [0.5, 2.8, 2.6], { shade: 0.8, ...more })
    // the screen turns its back to us a little, its light falls on the desk
    box(x, 3.8, z + 0.8, [0.5, 1, 0.4], { tone: TONE.INK })
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 2; j++)
        box(x - 1.65 + i * 1.1, 4.7 + j * 1.1, z + 0.8, [1.06, 1.06, 0.4], {
          tone: lit ? TONE.LIT : TONE.INK,
          group: more.group || 0,
        })
  }
  const person = (x, z, y0, { tone, group = 0, pose = 'sit', dir = 1 }) => {
    const say = { tone, group },
      stand = pose === 'stand' || pose === 'call'
    // legs, body, head; a sitting one is lower and its legs go forward
    const hip = y0 + (stand ? 2.6 : 0)
    for (const side of [-0.6, 0.6]) {
      if (stand) box(x + side, y0 + 1.3, z, [0.95, 2.6, 1], { tone: TONE.INK, group })
      else box(x + side, hip + 0.4, z + dir * 1, [0.95, 0.9, 2.2], { tone: TONE.INK, group })
    }
    for (let j = 0; j < 3; j++)
      for (const side of [-0.6, 0.6]) box(x + side, hip + 0.6 + j * 1.1, z, [1.16, 1.06, 1.4], say)
    for (const side of [-0.55, 0.55])
      for (const front of [-0.55, 0.55])
        for (const up of [0, 1])
          box(x + side, hip + 4.6 + up * 1.1, z + front, 1.06, { ...say, shade: 1 })
    // hands: on the keys, at rest, or one up in the air
    for (const side of [-1.65, 1.65]) {
      if (pose === 'call' && side > 0) box(x + side, hip + 5.4, z, [0.8, 5, 0.9], say)
      else if (pose === 'work') box(x + side * 0.9, hip + 2.4, z + dir * 1.1, [0.75, 0.8, 2.6], say)
      else box(x + side, hip + 1.7, z, [0.75, 2.8, 0.9], say)
    }
  }

  const colour = (agent, lit) => own(agent.colour ?? 0, lit)
  const seats = team.filter((agent) => agent.state === 'working'),
    calls = team.filter((agent) => agent.state === 'waiting'),
    rest = team.filter((agent) => agent.state === 'idle')
  let look = null
  DESKS.forEach(([x, z], i) => {
    const agent = seats[i]
    desk(x, z, 6, Boolean(agent), agent ? { group: agent.id } : {})
    box(x, 1.6, z - 2.7, [2.2, 0.5, 2], { shade: 0.8 })
    box(x, 0.7, z - 2.7, [0.6, 1.4, 0.6], { tone: TONE.INK })
    if (!agent) return
    person(x, z - 2.7, 1.9, { tone: colour(agent), group: agent.id, pose: 'work' })
    // what it is working on
    box(x + 2.2, 4, z - 0.4, 0.95, { tone: TONE.LIT, group: 5000 + agent.id })
    if (agent.id === focus) look = [x, 4, z - 1]
  })
  // more workers than desks stand behind the others
  seats.slice(DESKS.length).forEach((agent, i) => {
    person(-9 + i * 5, -4, 0, { tone: colour(agent), group: agent.id, pose: 'stand' })
    if (agent.id === focus) look = [-9 + i * 5, 4, -4]
  })

  // the sofa along the left wall, long enough for six
  for (let i = 0; i < 9; i++) {
    const z = SOFA[1] - 9 + i * 2
    box(SOFA[0], 1.2, z, [4, 1.6, 1.94], { shade: 0.95 })
    box(SOFA[0] - 1.7, 3.2, z, [1.1, 2.6, 1.94])
  }
  for (const end of [-10.4, 8.4]) box(SOFA[0], 2, SOFA[1] + end, [4, 3.2, 0.9])
  rest.forEach((agent, i) => {
    const z = SOFA[1] - 7.6 + i * 3.1,
      x = SOFA[0] + 0.2,
      say = { tone: colour(agent), group: agent.id }
    if (i > 5) return
    // they sit facing the room, so the figure is turned: legs to the right
    for (const side of [-0.6, 0.6])
      box(x + 1.6, 2.5, z + side, [2.6, 0.9, 0.95], { tone: TONE.INK, group: agent.id })
    for (let j = 0; j < 3; j++)
      for (const side of [-0.6, 0.6]) box(x, 2.6 + j * 1.1, z + side, [1.4, 1.06, 1.16], say)
    for (const side of [-0.55, 0.55])
      for (const front of [-0.55, 0.55])
        for (const up of [0, 1])
          box(x + front, 6.5 + up * 1.1, z + side, 1.06, { ...say, shade: 1 })
    if (agent.id === focus) look = [x, 4, z]
  })
  calls.forEach((agent, i) => {
    const [x, z] = CALLS[i % CALLS.length]
    // a lit round of floor under the one who waits: it is seen first
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++)
        if (Math.hypot(a, b) < 2.4)
          box(x + a * 1.2, 0.12, z + b * 1.2, [1.14, 0.3, 1.14], {
            tone: TONE.LIT,
            group: agent.id,
          })
    person(x, z, 0.2, { tone: colour(agent, true), group: agent.id, pose: 'call' })
    if (agent.id === focus) look = [x, 5, z]
  })

  // the boss: a wide desk by the window
  desk(BOSS[0], BOSS[1], 10, true)
  person(BOSS[0], BOSS[1] - 3, 1.9, { tone: TONE.INK, pose: 'work' })
  // finished work goes to the crystal: the same one that grows on Home
  const base = [-7, -11.5]
  box(base[0], 1.6, base[1], [3.4, 3.2, 3.4], { shade: 0.9 })
  const grown = 7 + Math.min(30, done)
  for (let i = 0; i < grown; i++) {
    const layer = Math.floor(i / 9),
      at = i % 9
    box(
      base[0] + ((at % 3) - 1) * 0.95,
      3.8 + layer * 0.95,
      base[1] + (Math.floor(at / 3) - 1) * 0.95,
      0.93,
      {
        tone: i >= grown - done ? TONE.LIT : TONE.ACCENT,
        group: i >= grown - done ? 4000 + i : 0,
      },
    )
  }
  return build.finish({
    floor: -0.62,
    view: look
      ? { yaw: 0.5, pitch: 0.42, fov: 18, pad: 1, at: look, window: 21 }
      : { yaw: 0.56, pitch: 0.56, fov: 18, pad: 1.02 },
    pickMove: [0, 1, 0],
    live: { kind: 'none', amount: 0 },
  })
}
