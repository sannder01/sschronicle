// Who is where. The office only shows what the statuses say: a working or waiting agent is at a
// desk, a resting one is in the lounge, a gone one walks out.
import { DOWN, LEFT, RIGHT, TILE, UP, findPath, walkable } from './plan.js'

const SPEED = 46 // pixels a second
const CAT_SPEED = 26
const PEOPLE = 6
const between = (min, max) => min + Math.random() * (max - min)
const pick = (list) => list[Math.floor(Math.random() * list.length)]
const middle = ({ c, r }) => ({ x: c * TILE + TILE / 2, y: r * TILE + TILE / 2 })
const tileOf = ({ x, y }) => ({ c: Math.floor(x / TILE), r: Math.floor(y / TILE) })
const same = (a, b) => a && b && a.c === b.c && a.r === b.r

/** The same agent always looks the same. */
function lookOf(id) {
  let hash = 0
  for (const letter of id) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0
  return hash % PEOPLE
}

export class Life {
  constructor(plan) {
    this.plan = plan
    this.people = new Map()
    this.still = false
    const [c, r] = [plan.doors[0].c, plan.doors[0].r - 2]
    this.cat = { ...middle({ c, r }), dir: DOWN, path: [], wait: 4, time: 0 }
  }

  /** `agents`: [{ id, ai, state, action }]. The first call puts everyone in place at once. */
  update(agents) {
    const first = !this.ready
    this.ready = true
    const present = new Set(agents.map((agent) => agent.id))
    for (const person of this.people.values())
      if (!present.has(person.id) && !person.leaving) this.leave(person)
    // those who need a desk choose first
    const order = [...agents].sort((a, b) => (a.state === 'idle') - (b.state === 'idle'))
    for (const agent of order) {
      let person = this.people.get(agent.id)
      const isNew = !person
      if (isNew) {
        const door = pick(this.plan.doors)
        person = {
          id: agent.id,
          ...middle(door),
          dir: UP,
          path: [],
          time: Math.random(),
          wait: 0,
          alpha: 0,
        }
        this.people.set(agent.id, person)
      }
      const moved = isNew || person.leaving || person.state !== agent.state
      Object.assign(person, {
        ai: agent.ai,
        state: agent.state,
        action: agent.action,
        look: lookOf(agent.id),
        leaving: false,
      })
      if (moved) this.settle(person)
      if (first) this.arrive(person)
    }
    if (this.still) this.freeze()
  }

  taken(kind, place) {
    for (const person of this.people.values())
      if (person[kind] === place && !person.leaving) return true
    return false
  }

  settle(person) {
    if (person.state === 'idle') {
      person.lastDesk = person.desk ?? person.lastDesk
      person.desk = null
      this.rest(person)
      return
    }
    person.spot = null
    if (!person.desk) {
      const free = this.plan.order.filter((seat) => !this.taken('desk', seat))
      person.desk = free.includes(person.lastDesk) ? person.lastDesk : (free[0] ?? null)
    }
    // more agents than desks: the rest work from the lounge
    if (person.desk) this.go(person, person.desk)
    else this.rest(person)
  }

  rest(person) {
    const free = this.plan.rests.filter((spot) => !this.taken('spot', spot))
    person.spot = pick(free) ?? this.anywhere()
    person.wait = between(25, 70)
    this.go(person, person.spot)
  }

  /** A free tile for a crowd bigger than the furniture. */
  anywhere() {
    for (let tries = 0; tries < 200; tries++) {
      const c = Math.floor(Math.random() * this.plan.width),
        r = 2 + Math.floor(Math.random() * (this.plan.height - 3))
      if (walkable(this.plan, c, r)) return { c, r, dir: DOWN }
    }
    return { ...this.plan.doors[0], dir: DOWN }
  }

  leave(person) {
    person.leaving = true
    person.desk = person.spot = null
    this.go(person, pick(this.plan.doors))
  }

  go(person, place) {
    person.goal = place
    const from = tileOf(person)
    person.path = same(from, place) ? [] : (findPath(this.plan, from, place) ?? [])
    // no way there (should not happen on these plans): appear at the place
    if (!person.path.length) Object.assign(person, middle(place))
  }

  arrive(person) {
    Object.assign(person, middle(person.goal), { path: [], alpha: 1, dir: person.goal.dir })
  }

  /** Motion is off in Chronicle: everyone is already where they were going. */
  freeze() {
    for (const person of [...this.people.values()])
      if (person.leaving) this.people.delete(person.id)
      else this.arrive(person)
    Object.assign(this.cat, { path: [], dir: DOWN, wait: 0 })
  }

  tick(seconds) {
    for (const person of [...this.people.values()]) {
      person.time += seconds
      if (this.walk(person, SPEED, seconds)) {
        const out = person.leaving && person.path.length < 2
        person.alpha = Math.max(0, Math.min(1, person.alpha + seconds * (out ? -3 : 3)))
        continue
      }
      if (person.leaving) {
        this.people.delete(person.id)
        continue
      }
      person.alpha = Math.min(1, person.alpha + seconds * 3)
      person.dir = person.goal.dir
      // someone resting changes the place from time to time
      if (person.state === 'idle' && (person.wait -= seconds) <= 0) this.rest(person)
    }
    this.moveCat(seconds)
  }

  walk(body, speed, seconds) {
    if (!body.path.length) return false
    let left = speed * seconds
    while (left > 0 && body.path.length) {
      const to = middle(body.path[0]),
        dx = to.x - body.x,
        dy = to.y - body.y,
        distance = Math.abs(dx) + Math.abs(dy)
      if (distance) body.dir = dx ? (dx > 0 ? RIGHT : LEFT) : dy > 0 ? DOWN : UP
      if (distance <= left) {
        Object.assign(body, to)
        body.path.shift()
        left -= distance
      } else {
        body.x += Math.sign(dx) * Math.min(left, Math.abs(dx))
        body.y += Math.sign(dy) * Math.min(left, Math.abs(dy))
        left = 0
      }
    }
    return true
  }

  moveCat(seconds) {
    const cat = this.cat
    cat.time += seconds
    if (this.walk(cat, CAT_SPEED, seconds)) return
    if (cat.dir !== UP) cat.dir = DOWN
    if ((cat.wait -= seconds) > 0) return
    cat.wait = between(6, 22)
    const from = tileOf(cat),
      to = this.anywhere()
    cat.path = findPath(this.plan, from, to)?.slice(0, 12) ?? []
  }
}

/** Sitting people are drawn lower, on their chair. */
export const isSitting = (person) => !person.path.length && Boolean(person.desk || person.spot?.sit)
