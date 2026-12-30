// Room files for the specs: made up, and signed by a key that only the test server trusts.
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto'
import { makePack, PART_SIZE, signedText } from '../../components/room/pack.mjs'

export function testRoomKeys() {
  // an Ed25519 key is any 32 bytes behind a fixed prefix
  const seed = createHash('sha256').update('chronicle room of the specs').digest(),
    privateKey = createPrivateKey({
      key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]),
      format: 'der',
      type: 'pkcs8',
    }),
    publicKey = createPublicKey(privateKey)
      .export({ format: 'der', type: 'spki' })
      .toString('base64')
  return { privateKey, publicKey }
}

/** `{ file, pieces, passport }`: a whole room file, its pieces and the signed list of them. */
export function testRoom(meta, files) {
  const pack = Buffer.from(makePack(meta, files)),
    pieces = []
  for (let at = 0; at < pack.length; at += PART_SIZE) pieces.push(pack.subarray(at, at + PART_SIZE))
  const parts = pieces.map((piece) => ({
    size: piece.length,
    sha256: createHash('sha256').update(piece).digest('hex'),
  }))
  const signature = sign(null, Buffer.from(signedText(parts)), testRoomKeys().privateKey),
    passport = { parts, signature: signature.toString('base64') },
    tail = Buffer.from(JSON.stringify(passport)),
    length = Buffer.alloc(4)
  length.writeUInt32LE(tail.length)
  return { file: Buffer.concat([pack, tail, length]), pieces, passport }
}
