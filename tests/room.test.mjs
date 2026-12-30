import test from 'node:test'
import assert from 'node:assert/strict'
import { makePack, openPack, PART_SIZE, signedText } from '../components/room/pack.mjs'
import { testRoom } from '../scripts/testing/room.mjs'

const bytes = (...list) => new Uint8Array(list)

test('a room file opens the way it was packed', () => {
  const meta = { views: [{ key: 'door', name: ['От двери', 'From the door'] }] }
  const pack = openPack(
    makePack(meta, { one: bytes(1, 2, 3), none: bytes(), two: bytes(9) }).buffer,
  )
  assert.deepEqual(pack.meta, meta)
  assert.deepEqual(new Uint8Array(pack.file('one')), bytes(1, 2, 3))
  assert.equal(pack.file('none').byteLength, 0)
  assert.deepEqual(new Uint8Array(pack.file('two')), bytes(9))
  assert.throws(() => pack.file('three'), /NO_FILE/)
})

test('anything else is not a room', () => {
  for (const wrong of [bytes(), bytes(1, 2, 3), bytes(1, 2, 3, 4, 5, 6, 7, 8, 9)])
    assert.throws(() => openPack(wrong.buffer), /NOT_A_ROOM/)
  const cut = makePack({}, { one: bytes(1) }).slice(0, 12)
  assert.throws(() => openPack(cut.buffer), /NOT_A_ROOM/)
})

test('a big room is cut into parts the site takes', () => {
  const { file, pieces, passport } = testRoom({}, { big: new Uint8Array(PART_SIZE + 10) })
  assert.equal(pieces.length, 2)
  assert.equal(passport.parts[0].size, PART_SIZE)
  const length = file.readUInt32LE(file.length - 4)
  assert.deepEqual(JSON.parse(file.subarray(-4 - length, -4).toString()), passport)
  assert.match(
    signedText(passport.parts),
    /^chronicle-room-v1\n3145728:[0-9a-f]{64}\n\d+:[0-9a-f]{64}$/,
  )
})
