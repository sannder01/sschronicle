import test from 'node:test'
import assert from 'node:assert/strict'
import { FORMS } from '../components/matter/forms/index.js'
import { LOOKS, lookFor } from '../components/matter/looks.js'

// invented numbers, the kind each space passes to the scene
export const SAMPLES = {
  home: [{}, { records: 0, today: 0 }, { records: 90000, today: 400 }],
  tasks: [
    {},
    { tasks: [{ id: 5, column: 1, weight: 3, hot: true }], done: 2 },
    {
      tasks: Array.from({ length: 160 }, (_, i) => ({
        id: i + 1,
        column: i % 5,
        weight: (i % 3) + 1,
      })),
      done: 40,
    },
  ],
  focus: [{}, { total: 1500, left: 0 }, { total: 5700, left: 5700 }, { total: 300, left: 12 }],
}

for (const [name, shape] of Object.entries(FORMS))
  test(`matter: the form "${name}" always uses exactly the cubes it is given`, () => {
    for (const data of SAMPLES[name] || [{}])
      for (const count of [900, 1500, 4000]) {
        const form = shape.build(count, data)
        assert.equal(form.count, count)
        assert.equal(form.pos.length, count * 4)
        assert.ok(form.used > 0 && form.used <= count, `${name}: ${form.used} of ${count}`)
        for (const list of [form.pos, form.scl, form.rot])
          assert.ok(list.every(Number.isFinite), `${name}: a number is missing`)
        for (let i = 0; i < count; i++) {
          const q = Math.hypot(...form.rot.slice(i * 4, i * 4 + 4))
          assert.ok(Math.abs(q - 1) < 0.01, `${name}: cube ${i} is not turned by a unit quaternion`)
        }
      }
  })

test('matter: one second moves one cube of the hourglass', () => {
  const upstairs = (left) => {
    const form = FORMS.focus.build(4000, { total: 1500, left })
    let above = 0
    for (let i = 0; i < form.used; i++) if (form.group[i] === 1 && form.pos[i * 4 + 1] > 0) above++
    return above
  }
  assert.equal(upstairs(1500) - upstairs(1499), 1)
  assert.equal(upstairs(700) - upstairs(690), 10)
  assert.equal(upstairs(0), 0)
})

test('matter: the crystal grows with the records', () => {
  const size = (records) => FORMS.home.build(4000, { records, today: 0 }).fitTo
  assert.ok(size(3000) > size(1200) && size(1200) > size(300))
})

// WCAG contrast of the words on every space's paper
const channel = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const light = (hex) => {
  const [r, g, b] = [1, 3, 5].map((at) => channel(parseInt(hex.slice(at, at + 2), 16) / 255))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
test('matter: accents and quiet text stay readable on every paper', () => {
  for (const [key, { l, d }] of Object.entries(LOOKS)) {
    assert.ok(contrast(l.text, l.bg) >= 4.5, `${key} light accent ${contrast(l.text, l.bg)}`)
    assert.ok(contrast(d.text, d.bg) >= 4.5, `${key} dark accent ${contrast(d.text, d.bg)}`)
    assert.ok(contrast('#55585f', l.bg) >= 4.5, `${key} light muted ${contrast('#55585f', l.bg)}`)
    assert.ok(contrast('#a5a5a6', d.bg) >= 4.5, `${key} dark muted`)
    assert.match(lookFor(key, 'dark').accent, /^#[0-9a-f]{6}$/)
  }
})
