// The pages of the diary that could not be saved (components/room/diary/drafts.js, shelf.js).
import assert from 'node:assert/strict'
import test from 'node:test'
import { makeDrafts, saveNow } from '../components/room/diary/drafts.js'
import { makeShelf } from '../components/room/diary/shelf.js'
import { DiaryWriter } from '../lib/diary/autosave.mjs'
import { emptyDiary } from '../lib/diary/format.mjs'

const tick = () => new Promise((done) => setTimeout(done))
/** A server that can be out of reach (`net.down`) or slow (`net.gate` is a promise). */
function world(t) {
  const net = { down: false, gate: null, asked: 0, days: new Map() },
    writer = (day) => {
      const saved = net.days.get(day) ?? { version: 0, document: emptyDiary() }
      const made = new DiaryWriter({
        entry: { entry_date: day, ...saved },
        userId: 'me',
        storage: null,
        delay: 60000,
        async request({ document, version }) {
          net.asked++
          const { gate, down } = net
          await gate
          if (down) throw new Error('offline')
          const now = net.days.get(day)?.version ?? 0
          if (now !== version)
            throw Object.assign(new Error('409'), {
              status: 409,
              data: { current: { entry_date: day, ...net.days.get(day) } },
            })
          net.days.set(day, { document, version: version + 1 })
          return { entry_date: day, ...net.days.get(day) }
        },
      })
      t.after(() => clearTimeout(made.timer))
      return made
    }
  return { net, writer }
}

test('every page that was not saved waits, and all of them are saved in the end', async (t) => {
  const { net, writer } = world(t),
    some = [],
    drafts = makeDrafts((value) => some.push(value))
  let told = 0
  drafts.on(() => told++)
  net.down = true
  const [one, two] = ['2026-01-02', '2026-01-01'].map((day) => Object.assign(writer(day), { day }))
  one.update({ text: 'one' })
  two.update({ text: 'two' })
  assert.deepEqual(await Promise.all([one, two].map((w) => drafts.keep('me', w.day, w))), [
    false,
    false,
  ])
  assert.deepEqual(drafts.lost(), [
    { user: 'me', day: '2026-01-01', conflict: false },
    { user: 'me', day: '2026-01-02', conflict: false },
  ])
  assert.equal(drafts.lost(), drafts.lost(), 'the same array until it changes')
  assert.equal(some.at(-1), true)
  assert.equal(drafts.of('me', '2026-01-02').document.text, 'one')
  assert.equal(drafts.of('other', '2026-01-02'), null)

  net.down = false
  await drafts.retry('other')
  assert.equal(net.days.size, 0, 'somebody else saves nothing of it')
  await drafts.retry('me')
  assert.deepEqual([...net.days.values()].map(({ document }) => document.text).sort(), [
    'one',
    'two',
  ])
  assert.deepEqual(drafts.lost(), [])
  assert.equal(some.at(-1), false)
  assert.ok(told >= 3)
})

test('he comes back to a page while it is being saved: one writer goes on', async (t) => {
  const { net, writer } = world(t),
    drafts = makeDrafts(),
    own = writer('2026-01-01')
  let open
  net.gate = new Promise((done) => (open = done))
  own.update({ text: 'first' })
  const left = drafts.keep('me', '2026-01-01', own)
  assert.equal(drafts.take('me', '2026-01-01'), own)
  assert.equal(drafts.take('me', '2026-01-01'), null)
  own.update({ text: 'first, second' })
  open()
  assert.equal(await left, true)
  assert.equal(net.days.get('2026-01-01').document.text, 'first, second')
  assert.equal(own.conflict, null)
  assert.deepEqual(drafts.lost(), [])
})

test('a page that waits is not told about when he has come back to it', async (t) => {
  const { net, writer } = world(t),
    drafts = makeDrafts(),
    own = writer('2026-01-01')
  net.down = true
  own.update({ text: 'words' })
  const left = drafts.keep('me', '2026-01-01', own)
  drafts.take('me', '2026-01-01')
  assert.equal(await left, false)
  assert.deepEqual(drafts.lost(), [])
  assert.equal(await drafts.keep('me', '2026-01-01', own), false)
  assert.equal(drafts.lost().length, 1)
})

test('a page that has changed elsewhere waits for his choice', async (t) => {
  const { net, writer } = world(t),
    drafts = makeDrafts(),
    own = writer('2026-01-01')
  net.days.set('2026-01-01', { version: 4, document: { ...emptyDiary(), text: 'from a phone' } })
  own.update({ text: 'from the room' })
  await drafts.keep('me', '2026-01-01', own)
  assert.deepEqual(drafts.lost(), [{ user: 'me', day: '2026-01-01', conflict: true }])
  const { asked } = net
  await drafts.retry('me')
  assert.equal(net.asked, asked, 'nothing is sent before he has chosen')
  await drafts.take('me', '2026-01-01').resolve('local')
  assert.equal(net.days.get('2026-01-01').document.text, 'from the room')
})

test('a page without changes does not wait, and a late answer does not end the matter', async (t) => {
  const { net, writer } = world(t),
    drafts = makeDrafts(),
    own = writer('2026-01-01')
  assert.equal(await drafts.keep('me', '2026-01-01', own), true)
  assert.equal(net.asked, 0)

  // the first request hangs, the connection is back, and only then it fails
  let open
  net.gate = new Promise((done) => (open = done))
  net.down = true
  own.update({ text: 'words' })
  own.flush()
  net.gate = null
  net.down = false
  const saved = saveNow(own)
  await tick()
  open()
  assert.equal(await saved, true)
  assert.equal(net.asked, 2)
  assert.equal(net.days.get('2026-01-01').document.text, 'words')
})

test('an old answer of the server does not replace what was saved meanwhile', async () => {
  let answer
  const shelf = makeShelf((url, { method } = {}) =>
      method === 'PUT'
        ? Promise.resolve({ version: 2 })
        : new Promise((done) => (answer = () => done({ version: 1 }))),
    ),
    coming = shelf.load('2026-01-01')
  await shelf.save('2026-01-01', {})
  answer()
  assert.deepEqual(await coming, { version: 2 })
  assert.deepEqual(shelf.peek('2026-01-01'), { version: 2 })
})
