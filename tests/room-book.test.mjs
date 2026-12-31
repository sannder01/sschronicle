import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { Acts } from '../components/room/engine/acts.js'
import { Diary } from '../components/room/engine/book.js'
import { flat, isSingle, through } from '../components/room/diary/lens.js'
import { makeShelf } from '../components/room/diary/shelf.js'

const DT = 1 / 60
const LOOK = { at: [1.7, 3.9, 0.77], turn: -4, size: [0.152, 0.206], thick: 0.03 }

function mockGlobals(t, patch) {
  const saved = Object.keys(patch).map((key) => [
    key,
    Object.getOwnPropertyDescriptor(globalThis, key),
  ])
  for (const [key, value] of Object.entries(patch))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
  t.after(() => {
    for (const [key, old] of saved)
      if (old) Object.defineProperty(globalThis, key, old)
      else delete globalThis[key]
  })
}

function makeBook(t) {
  const pen = new Proxy(
    { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) },
    { get: (own, name) => own[name] ?? (() => ({ addColorStop() {} })), set: () => true },
  )
  mockGlobals(t, {
    document: { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) },
  })
  const part = (w, h, name = 'leather') => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, LOOK.size[1]),
      new THREE.MeshStandardMaterial({ name }),
    )
    mesh.position.set(LOOK.at[0], LOOK.at[2], -LOOK.at[1])
    for (const light of ['lA', 'lB', 'lC', 'lD', 'lE'])
      mesh.geometry.setAttribute(light, mesh.geometry.attributes.uv)
    return mesh
  }
  const groups = {
      vc_diaB: [part(0.15, 0.002), part(0.004, 0.001, 'ribbon')],
      vc_diaP: [part(0.145, 0.024)],
      vc_diaF: [part(0.15, 0.002)],
      vc_diaS: [part(0.004, 0.03)],
      vc_diaZ: [part(0.01, 0.03)],
    },
    scene = new THREE.Scene()
  return new Diary({ scene, groups, look: LOOK, uniforms: {} })
}
const canvas = (name) => ({ name, width: 10, height: 14 })
const run = (book, seconds) => {
  for (let i = 0; i < seconds / DT; i++) book.update(DT)
}
const settled = async (promise) =>
  Promise.race([promise, new Promise((done) => setTimeout(done, 5, 'still in the air'))])
const words = (book) => [book.now.left, book.now.right].map((map) => map?.image.name ?? null)

function openBook(t) {
  const book = makeBook(t)
  while (!book.show(1, DT));
  book.write({ left: canvas('a-left'), right: canvas('a-right'), lines: canvas('lines') })
  return book
}
const NEXT = { left: canvas('b-left'), right: canvas('b-right') }

test('the book opens and shuts, and its open pages lie on both sides of the fold', (t) => {
  const book = makeBook(t)
  let steps = 0
  while (!book.show(1, DT)) assert.ok(++steps < 1000)
  assert.equal(book.k, 1)
  assert.ok(steps * DT > 1, 'it is a film, not a jump')
  const [right, left] = book.sheets.map(({ geometry, visible }) => {
    assert.equal(visible, true)
    geometry.computeBoundingBox()
    return geometry.boundingBox
  })
  assert.ok(Math.abs(right.min.x - book.fold) < 1e-6 && Math.abs(left.max.x - book.fold) < 1e-6)
  assert.ok(Math.abs(right.max.x - right.min.x - book.page.w) < 0.002)
  assert.ok(Math.abs(left.max.x - left.min.x - book.page.w) < 0.002)
  while (!book.show(0, DT)) assert.ok(++steps < 2000)
  assert.deepEqual(
    book.sheets.map((sheet) => sheet.visible),
    [false, false],
  )
})

test('a turned sheet brings the next pages and tells when they have come', async (t) => {
  const book = openBook(t)
  assert.deepEqual(words(book), ['a-left', 'a-right'])
  const coming = book.turn({ dir: 1, next: NEXT })
  assert.equal(book.busy, true)
  run(book, 0.3)
  assert.equal(await settled(coming), 'still in the air')
  assert.equal(book.leaves[0].visible, true)
  run(book, 1)
  assert.equal(await settled(coming), true)
  assert.deepEqual(words(book), ['b-left', 'b-right'])
  assert.equal(book.busy, false)
  assert.equal(book.leaves[0].visible, false)
})

test('while a sheet is in the air each side shows the right words', (t) => {
  const seen = (mesh, side) =>
    mesh.material.userData.ink[side ? 'inkB' : 'inkA'].value.image.name ?? null
  for (const [dir, right, left, face, back] of [
    [1, 'b-right', 'a-left', 'a-right', 'b-left'],
    [-1, 'a-right', 'b-left', 'b-right', 'a-left'],
  ]) {
    const book = openBook(t)
    book.turn({ dir, next: NEXT })
    run(book, 0.2)
    assert.deepEqual([seen(book.sheets[0], 0), seen(book.sheets[1], 1)], [right, left])
    assert.deepEqual([seen(book.leaves[0], 0), seen(book.leaves[0], 1)], [face, back])
  }
})

test('a sheet that is held follows the finger and falls where it is let go', async (t) => {
  const book = openBook(t),
    pulled = book.turn({ dir: 1, next: NEXT, held: true })
  run(book, 1)
  assert.equal(book.flight.p, 0, 'nobody has pulled it yet')
  book.pull(0.3)
  run(book, 0.5)
  assert.ok(Math.abs(book.flight.p - 0.3) < 0.01)
  book.drop(false)
  run(book, 1)
  assert.equal(await settled(pulled), false)
  assert.deepEqual(words(book), ['a-left', 'a-right'])

  const over = book.turn({ dir: 1, next: NEXT, held: true })
  book.pull(0.7)
  run(book, 0.5)
  book.drop(true)
  run(book, 1)
  assert.equal(await settled(over), true)
  assert.deepEqual(words(book), ['b-left', 'b-right'])
})

test('a new turn or a shut book ends the sheet in the air, so nobody waits for it forever', async (t) => {
  const book = openBook(t),
    first = book.turn({ dir: 1, next: NEXT })
  run(book, 0.05)
  const second = book.turn({ dir: 1, next: { left: canvas('c-left'), right: canvas('c-right') } })
  assert.equal(await settled(first), false)
  run(book, 0.05)
  book.show(0, DT)
  assert.equal(await settled(second), false)
  assert.equal(book.flight, null)
})

test('the ink of the book fades under the living page and comes back with the next words', (t) => {
  const book = openBook(t)
  book.fade(0, 100)
  run(book, 0.05)
  assert.ok(book.share > 0.3 && book.share < 0.7)
  run(book, 0.1)
  assert.deepEqual([book.share, book.busy], [0, false])
  book.write({ left: canvas('d'), right: canvas('e') })
  assert.equal(book.share, 1)
})

test('the camera sees both open pages whole, and a flat page lies on them corner to corner', (t) => {
  const book = openBook(t),
    acts = new Acts({ views: {}, frames: { book: book.frame }, diary: book, motion: true })
  for (const [w, h] of [
    [1280, 720],
    [1440, 900],
    [1920, 945],
    [390, 844],
    [844, 390],
  ]) {
    mockGlobals(t, { innerWidth: w, innerHeight: h })
    for (const side of isSingle(w, h) ? [0, 1] : [1]) {
      acts.read({ side }, true)
      const { p, q, fov } = acts.bookView(),
        camera = new THREE.PerspectiveCamera(fov, w / h, 0.01, 10)
      camera.position.copy(p)
      camera.quaternion.copy(q)
      camera.updateMatrixWorld()
      const corners = book.corners(camera),
        shown = isSingle(w, h) ? [['left', 'right'][side]] : ['left', 'right']
      for (const name of shown) {
        const page = corners[name]
        for (const [x, y] of page) {
          assert.ok(x > -1 && x < w + 1, `${w}x${h} ${name}: ${x}`)
          if (h >= 560) assert.ok(y > 0 && y < h, `${w}x${h} ${name}: ${y}`)
        }
        assert.ok(page[0][1] >= 20 && page[3][1] > page[0][1])
        const m = flat(600, 813, page)
        for (const [i, corner] of [
          [0, 0],
          [600, 0],
          [600, 813],
          [0, 813],
        ].entries()) {
          const back = through(m, ...page[i])
          assert.ok(Math.hypot(back[0] - corner[0], back[1] - corner[1]) < 1e-6)
        }
      }
    }
  }
})

test('the camera slides to the other page and over the keyboard, then it rests', () => {
  const acts = new Acts({ views: {}, frames: {}, motion: true })
  assert.equal(acts.slide(DT), false)
  acts.read({ side: 0, pan: 120 })
  let steps = 0
  while (acts.slide(DT)) assert.ok(++steps < 300)
  assert.ok(steps > 5)
  assert.deepEqual([acts.reading.side, acts.reading.pan], [0, 120])
  acts.read({ side: 1 }, true)
  assert.deepEqual([acts.reading.side, acts.slide(DT)], [1, false])
})

test('the shelf reads a day once, shares what is on its way and remembers what was saved', async (t) => {
  let now = 0
  mockGlobals(t, { performance: { now: () => now } })
  const asked = [],
    shelf = makeShelf(async (url, options) => {
      asked.push(`${options?.method ?? 'GET'} ${url}`)
      return { version: asked.length, ...options?.body }
    })
  assert.equal(shelf.peek('2026-01-02'), null)
  const [one, two] = await Promise.all([shelf.load('2026-01-02'), shelf.load('2026-01-02')])
  assert.equal(one, two)
  assert.deepEqual(asked, ['GET /api/diary/2026-01-02'])

  const saved = await shelf.save('2026-01-02', { document: 'new' })
  assert.equal(shelf.peek('2026-01-02'), saved)
  assert.equal(await shelf.load('2026-01-02'), saved)
  assert.equal(asked.length, 2)

  now = 60000
  assert.equal(shelf.peek('2026-01-02'), saved, 'an old page is better than an empty one')
  await shelf.load('2026-01-02')
  assert.equal(asked.length, 3, 'another device may have changed it')
})

test('a day that could not be read is asked for again', async () => {
  let fail = true
  const shelf = makeShelf(async () => {
    if (fail) throw new Error('offline')
    return { version: 1 }
  })
  await assert.rejects(shelf.load('2026-01-03'), /offline/)
  fail = false
  assert.deepEqual(await shelf.load('2026-01-03'), { version: 1 })
})
