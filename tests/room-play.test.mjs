import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { BAR, onPage, placeOn } from '../components/room/place.js'
import { FOLD, H, PAGE, W, isSingle, place } from '../world/rooms/diary/place.js'
import { Seats } from '../components/room/engine/seats.js'
import { Acts } from '../components/room/engine/acts.js'

const DT = 1 / 30
const MAX_STEPS = 1000

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

function glassFor(w, h) {
  const part = Math.min(0.955, (1.12 * (w / h) * 0.335) / 0.595)
  const gh = h * part
  const gw = (gh * 0.595) / 0.335
  return { x: (w - gw) / 2, y: (h - gh) / 2, w: gw, h: gh }
}

function mockGlobals(t, patch) {
  const saved = Object.entries(patch).map(([key, value]) => {
    const had = Object.prototype.hasOwnProperty.call(globalThis, key)
    const prev = globalThis[key]
    globalThis[key] = value
    return [key, had, prev]
  })
  t.after(() => {
    for (const [key, had, prev] of saved) {
      if (had) globalThis[key] = prev
      else delete globalThis[key]
    }
  })
}

function runUntil(step, done, limit = MAX_STEPS) {
  for (let i = 0; i < limit; i++) {
    if (done()) return i
    step(DT)
  }
  assert.ok(done(), `did not finish in ${limit} steps`)
  return limit
}

function fakePlayer(x = 2, z = -2, yaw = 0) {
  return {
    p: new THREE.Vector3(x, 0, z),
    yaw,
    v: 0,
    sp: 0,
    busy: false,
    first: false,
    hero: { sit: null },
    walk(dt, tx, tz) {
      const dx = tx - this.p.x
      const dz = tz - this.p.z
      const dist = Math.hypot(dx, dz)
      const step = 2 * dt
      if (dist <= step) {
        this.p.set(tx, 0, tz)
        return true
      }
      this.p.x += (dx / dist) * step
      this.p.z += (dz / dist) * step
      return false
    },
    turn(dt, target) {
      const diff = wrap(target - this.yaw)
      const step = 6 * dt
      if (Math.abs(diff) <= step) {
        this.yaw = target
        return true
      }
      this.yaw += Math.sign(diff) * step
      return false
    },
    place(x, y, yaw) {
      this.p.set(x, 0, -y)
      this.yaw = yaw
    },
  }
}

function seatMap() {
  return {
    pc: {
      axis: [1, 2],
      sides: [0, 180],
      feet: 0.45,
      facing: 90,
      hip: 0.48,
      back: 0.08,
      toe: 0.1,
      lean: 0.1,
      hands: [
        [0.8, 2.3, 0.75],
        [1.2, 2.3, 0.75],
      ],
      look: [1, 2.5, 1.1],
      now: 90,
      sink: 0.03,
    },
    diary: {
      axis: [3, 1],
      sides: [-90, 90],
      feet: 0.45,
      facing: 0,
      hip: 0.46,
      back: 0.06,
      toe: 0.1,
      lean: 0.12,
      hands: [
        [3.3, 0.85, 0.74],
        [3.3, 1.15, 0.74],
      ],
      look: [3.4, 1, 0.78],
    },
  }
}

function fakeActs({ yard = null } = {}) {
  const events = []
  const scenes = []
  const viewCalls = []
  const player = fakePlayer(3, -1, 0)
  let standTime = 0
  const seats = {
    keys: new Set(['pc', 'diary']),
    phase: 'free',
    has(key) {
      return this.keys.has(key)
    },
    near() {
      return null
    },
    sit() {
      this.phase = 'walk'
      return true
    },
    jump() {
      this.phase = 'sat'
      player.busy = true
    },
    stand() {
      events.push('stand')
      this.phase = 'up'
      standTime = 0
    },
    update(dt) {
      if (this.phase !== 'up') return
      standTime += dt
      if (standTime >= 0.2) {
        this.phase = 'free'
        player.busy = false
        events.push('free')
      }
    },
  }
  const diary = {
    open: 0,
    show(to, dt) {
      const prev = this.open
      const diff = to - this.open
      const step = dt * 3
      this.open = Math.abs(diff) <= step ? to : this.open + Math.sign(diff) * step
      if (to === 0 && prev > 0 && this.open === 0) events.push('book-closed')
      return this.open === to
    },
  }
  const frames = {
    screen: {
      centre: new THREE.Vector3(),
      normal: new THREE.Vector3(0, 0, 1),
      right: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 1, 0),
      w: 0.595,
      h: 0.335,
    },
    book: {
      fold: new THREE.Vector3(),
      normal: new THREE.Vector3(0, 1, 0),
      right: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 0, -1),
      w: 0.4,
      h: 0.25,
    },
  }
  const sash = {
    open: 0,
    setDoor(v) {
      this.open = v
    },
  }
  const outside = { yard }
  let flight = 0
  const acts = new Acts({
    views: {},
    player,
    seats,
    frames,
    diary,
    sash,
    outside,
    motion: true,
    setView(name) {
      viewCalls.push(name)
      flight = 0.15
    },
    onScene(state) {
      scenes.push(state)
    },
  })
  const tick = (dt) => {
    flight = Math.max(0, flight - dt)
    acts.update(dt, flight === 0)
  }
  return { acts, player, seats, diary, sash, outside, events, scenes, viewCalls, tick }
}

test('placeOn fits the page inside the monitor glass', () => {
  assert.ok(BAR > 0)
  for (const [w, h] of [
    [1280, 720],
    [1440, 900],
    [1920, 945],
    [2560, 1440],
    [1024, 1366],
  ]) {
    const glass = glassFor(w, h)
    const { k, x, y } = placeOn(glass, w, h)
    const pw = w * k
    const ph = h * k
    assert.ok(k > 0 && k <= 1, `${w}x${h}: scale`)
    assert.ok(x >= glass.x, `${w}x${h}: left`)
    assert.ok(x + pw <= glass.x + glass.w, `${w}x${h}: right`)
    assert.ok(y >= glass.y + BAR, `${w}x${h}: under bar`)
    assert.ok(y + ph <= glass.y + glass.h - glass.h * 0.048, `${w}x${h}: above taskbar`)
    assert.ok(Math.abs(pw / ph - w / h) < 1e-9, `${w}x${h}: aspect`)
    assert.ok(Math.abs(x + pw / 2 - (glass.x + glass.w / 2)) < 1e-9, `${w}x${h}: centered`)
  }
})

test('onPage maps coordinates only when data-desk is set', (t) => {
  const dataset = {}
  mockGlobals(t, {
    innerWidth: 1280,
    document: {
      documentElement: { dataset },
      body: { getBoundingClientRect: () => ({ left: 100, top: 60, width: 640 }) },
    },
  })
  assert.deepEqual(onPage(320, 180), [320, 180])
  dataset.desk = '1'
  assert.deepEqual(onPage(100, 60), [0, 0])
  assert.deepEqual(onPage(420, 240), [640, 360])
})

test('the painted diary of the world fits desktop spreads and a single mobile page', () => {
  for (const [w, h] of [
    [1440, 900],
    [1920, 945],
  ]) {
    assert.equal(isSingle(w, h), false)
    const [x0, y0, x1, y1] = place(w, h)
    assert.ok(x0 >= 0 && y0 >= 0 && x1 <= w && y1 <= h)
    assert.ok(x1 > x0 && y1 > y0)
    assert.ok(Math.abs((x1 - x0) / (y1 - y0) - W / H) < 1e-9)
    const fold = x0 + (FOLD * (x1 - x0)) / W
    assert.ok(Math.abs(fold / w - 0.5) < 0.01)
  }

  assert.equal(isSingle(390, 844), true)
  const [x0, y0, x1, y1] = place(390, 844)
  assert.ok(x0 < 0 && x1 > 390 && y1 > y0)
  const across = (x1 - x0) / W
  assert.ok(Math.abs(x0 + FOLD * across) < 1e-9)
  assert.ok(x0 + (FOLD + PAGE) * across <= 390)
})

test('Seats.sit passes walk, turn, down, swing, sat and ends at the seat axis', () => {
  const player = fakePlayer(2, -2, 0)
  const seats = new Seats({ player, seats: seatMap() })
  assert.equal(seats.sit('pc'), true)
  assert.equal(player.busy, true)

  const phases = [seats.phase]
  runUntil(
    (dt) => {
      seats.update(dt)
      if (phases.at(-1) !== seats.phase) phases.push(seats.phase)
    },
    () => seats.phase === 'sat',
  )

  assert.deepEqual(phases, ['walk', 'turn', 'down', 'swing', 'sat'])
  assert.equal(player.busy, true)
  assert.ok(Math.abs(player.p.x - 1) < 1e-6)
  assert.ok(Math.abs(player.p.z - -2) < 1e-6)
})

test('Seats.stand from sat frees the hero on the approached side', () => {
  for (const [startX, expectedX] of [
    [2, 1.45],
    [0, 0.55],
  ]) {
    const player = fakePlayer(startX, -2, 0)
    const seats = new Seats({ player, seats: seatMap() })
    assert.equal(seats.sit('pc'), true)
    runUntil(
      (dt) => seats.update(dt),
      () => seats.phase === 'sat',
    )

    seats.stand()
    runUntil(
      (dt) => seats.update(dt),
      () => seats.phase === 'free',
    )

    assert.equal(seats.phase, 'free')
    assert.equal(player.busy, false)
    assert.equal(player.hero.sit, null)
    assert.ok(Math.abs(player.p.x - expectedX) < 1e-6)
    assert.ok(Math.abs(player.p.z - -2) < 1e-6)
  }
})

test('Seats.stand called mid-sit still frees the hero', () => {
  for (const stopAt of ['walk', 'turn', 'down', 'swing']) {
    const player = fakePlayer(2, -2, 0)
    const seats = new Seats({ player, seats: seatMap() })
    assert.equal(seats.sit('pc'), true)
    runUntil(
      (dt) => seats.update(dt),
      () => seats.phase === stopAt,
    )

    seats.stand()
    runUntil(
      (dt) => seats.update(dt),
      () => seats.phase === 'free',
    )

    assert.equal(seats.phase, 'free')
    assert.equal(player.busy, false)
    assert.equal(player.hero.sit, null)
  }
})

// A desk behind the seat: the chair may turn 82 degrees from it, and he stands aside from the desk.
function deskSeats() {
  const { pc } = seatMap()
  return { pc: { ...pc, facing: 180, now: 148, sides: [-98, 98], aside: 0.14 } }
}

test('the chair never turns its back into the desk, from whatever side he comes', () => {
  const player = fakePlayer(2, -3, 0)
  const seats = new Seats({
    player,
    seats: deskSeats(),
    scene: new THREE.Scene(),
    chair: [new THREE.Object3D()],
  })
  const facing = Math.PI
  let widest = 0
  const watch = (dt) => {
    seats.update(dt)
    const off = seats.angle - facing
    widest = Math.max(widest, Math.abs(Math.atan2(Math.sin(off), Math.cos(off))))
  }
  for (const y of [3, 1, 3]) {
    player.p.set(2, 0, -y)
    assert.equal(seats.sit('pc'), true)
    assert.equal(Math.sign(seats.side.deg), y > 2 ? 1 : -1)
    runUntil(watch, () => seats.phase === 'sat')
    seats.stand()
    runUntil(watch, () => seats.phase === 'free')
  }
  assert.ok(widest > 1.4, 'the chair does turn')
  assert.ok(widest <= (82 * Math.PI) / 180 + 1e-6, `turned ${(widest * 180) / Math.PI}`)
})

test('he stands aside from the desk, and his feet stay there while he sits down', () => {
  for (const y of [3, 1]) {
    const player = fakePlayer(2, -y, 0)
    const seats = new Seats({ player, seats: deskSeats() })
    seats.sit('pc')
    const { x, y: away } = seats.side
    assert.ok(Math.abs(x - (1 + 0.45 * Math.cos((98 * Math.PI) / 180) + 0.14)) < 1e-9)
    let seen = 0
    runUntil(
      (dt) => {
        seats.update(dt)
        if (seats.phase !== 'down') return
        const { sit } = player.hero,
          sin = Math.sin(player.yaw),
          cos = Math.cos(player.yaw)
        assert.ok(Math.abs(player.p.x + seats.k * (sit.across * cos + sit.feet * sin) - x) < 1e-6)
        assert.ok(
          Math.abs(player.p.z + seats.k * (sit.feet * cos - sit.across * sin) + away) < 1e-6,
        )
        seen++
      },
      () => seats.phase === 'sat',
    )
    assert.ok(seen > 5)
    assert.ok(Math.abs(player.hero.sit.across) < 1e-9)
    assert.ok(Math.abs(player.hero.sit.feet - 0.45) < 1e-9)
  }
})

test('Seats.sit returns false while a sit is already in progress', () => {
  const player = fakePlayer(2, -2, 0)
  const seats = new Seats({ player, seats: seatMap() })
  assert.equal(seats.sit('pc'), true)
  assert.equal(seats.sit('diary'), false)
  assert.equal(seats.sit('pc'), false)

  runUntil(
    (dt) => seats.update(dt),
    () => seats.phase === 'sat',
  )
  assert.equal(seats.sit('diary'), false)
  assert.equal(seats.at, 'pc')
})

test('Seats.jump seats the hero immediately', () => {
  const player = fakePlayer(2, -2, 0)
  const seats = new Seats({ player, seats: seatMap() })
  seats.jump('pc')

  assert.equal(seats.phase, 'sat')
  assert.equal(seats.at, 'pc')
  assert.equal(seats.k, 1)
  assert.equal(player.busy, true)
  assert.equal(player.hero.sit.k, 1)
  assert.equal(player.hero.sit.reach, 1)
  assert.ok(Math.abs(player.p.x - 1) < 1e-6)
  assert.ok(Math.abs(player.p.z - -2) < 1e-6)
})

test('Acts diary act reaches here, closes the book before standing, and ends with onScene(null)', () => {
  const { acts, seats, diary, events, scenes, viewCalls, tick } = fakeActs()
  assert.equal(acts.begin('diary', 'overview', false), true)
  runUntil(tick, () => acts.phase === 'here')

  assert.equal(acts.phase, 'here')
  assert.equal(diary.open, 1)
  assert.deepEqual(viewCalls, ['book'])

  acts.leave()
  assert.equal(seats.phase, 'sat')
  runUntil(
    (dt) => {
      tick(dt)
      if (diary.open > 0) assert.equal(seats.phase, 'sat')
    },
    () => acts.key === null,
  )

  assert.equal(diary.open, 0)
  assert.equal(seats.phase, 'free')
  assert.deepEqual(events, ['book-closed', 'stand', 'free'])
  assert.deepEqual(viewCalls, ['book', 'overview'])
  assert.equal(scenes.at(-1), null)
  assert.ok(scenes.some((s) => s?.key === 'diary' && s?.phase === 'here'))
})

test('Acts rejects a second begin during an act', () => {
  const { acts } = fakeActs()
  assert.equal(acts.begin('bed', 'overview', false), false)
  assert.equal(acts.begin('diary', 'overview', false), true)
  assert.equal(acts.begin('pc', 'overview', false), false)
  assert.equal(acts.begin('diary', 'overview', false), false)
  assert.equal(acts.key, 'diary')
})

test('at the window he waits for the yard that is still being made', () => {
  const { acts, outside, player, sash, scenes, viewCalls, tick } = fakeActs()
  assert.equal(acts.begin('window', 'overview', false), true)
  for (let i = 0; i < 90; i++) tick(DT)
  assert.equal(sash.open, 1)
  assert.deepEqual([acts.phase, viewCalls], ['going', []])

  let restored = 0
  outside.yard = { restore: () => restored++ }
  tick(DT)
  assert.deepEqual([acts.phase, viewCalls], ['going', ['out']], 'the camera has only begun to fly')
  runUntil(tick, () => acts.phase === 'here')
  assert.deepEqual(viewCalls, ['out'])
  acts.leave()
  runUntil(tick, () => acts.key === null)
  assert.deepEqual([sash.open, player.busy, restored, scenes.at(-1)], [0, false, 1, null])
})

test('a yard that could not be made lets him go', () => {
  const { acts, outside, player, sash, tick } = fakeActs()
  assert.equal(acts.begin('window', 'overview', false), true)
  for (let i = 0; i < 20; i++) tick(DT)
  outside.failed = true
  runUntil(tick, () => acts.key === null)
  assert.deepEqual([sash.open, player.busy], [0, false])
  assert.equal(acts.begin('window', 'overview', false), false)
})
