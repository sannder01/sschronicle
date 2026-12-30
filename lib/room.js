// "Room": the user's own 3D room. Its files are personal, so they live in the database and only
// their owner can read them. Nobody can fill the database through it either: an upload starts with
// a signed list of parts, and the key that signs it never leaves the owner's computer.
import { createHash, createPublicKey, randomUUID, verify } from 'node:crypto'
import { MAX_PARTS, PART_SIZE, signedText } from '@/components/room/pack.mjs'
import { ApiError } from './api-error.js'
import { query, transaction } from './db.js'

const PUBLIC_KEY = 'MCowBQYDK2VwAyEABKGhzqlZPZd14Uf1l+EPYKI28Mo/if95Ih/lewAHOjg='

const missing = () => new ApiError(404, 'Room not found.', 'NOT_FOUND')
const wrong = (message) => new ApiError(400, message, 'VALIDATION_ERROR')
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

function signedBy(parts, signature) {
  const key = createPublicKey({
    key: Buffer.from(process.env.ROOM_PUBLIC_KEY || PUBLIC_KEY, 'base64'),
    format: 'der',
    type: 'spki',
  })
  return verify(null, Buffer.from(signedText(parts)), key, Buffer.from(signature, 'base64'))
}

/** The room of this user: `{ id, parts: [bytes, …] }` or null. */
export async function roomOf(userId) {
  const { rows } = await query(
    'SELECT id,parts FROM room_packs WHERE user_id=$1 AND ready ORDER BY created_at DESC LIMIT 1',
    [userId],
  )
  return rows[0] ? { id: rows[0].id, parts: rows[0].parts.map((part) => part.size) } : null
}

export async function startUpload(userId, { parts, signature }) {
  const list =
    Array.isArray(parts) &&
    parts.length > 0 &&
    parts.length <= MAX_PARTS &&
    parts.every(
      (part) =>
        Number.isInteger(part?.size) &&
        part.size > 0 &&
        part.size <= PART_SIZE &&
        typeof part.sha256 === 'string' &&
        /^[0-9a-f]{64}$/.test(part.sha256),
    )
  if (!list || typeof signature !== 'string' || signature.length > 200)
    throw wrong('Invalid room file.')
  if (!signedBy(parts, signature))
    throw new ApiError(403, 'This room file is not signed by its owner.', 'ROOM_NOT_SIGNED')
  const id = randomUUID()
  await transaction(async (client) => {
    await client.query('DELETE FROM room_packs WHERE user_id=$1 AND NOT ready', [userId])
    await client.query('INSERT INTO room_packs(id,user_id,parts) VALUES($1,$2,$3)', [
      id,
      userId,
      JSON.stringify(parts.map(({ size, sha256 }) => ({ size, sha256 }))),
    ])
  })
  return { id }
}

async function packOf(userId, id, ready) {
  if (!UUID.test(id)) throw missing()
  const { rows } = await query(
    'SELECT parts FROM room_packs WHERE id=$1 AND user_id=$2 AND ready=$3',
    [id, userId, ready],
  )
  if (!rows[0]) throw missing()
  return rows[0].parts
}
const partNumber = (value, parts) => {
  if (!/^\d{1,2}$/.test(value) || !parts[Number(value)]) throw missing()
  return Number(value)
}

export async function savePart(userId, id, part, data) {
  const parts = await packOf(userId, id, false),
    n = partNumber(part, parts)
  if (
    data.byteLength !== parts[n].size ||
    createHash('sha256').update(data).digest('hex') !== parts[n].sha256
  )
    throw wrong('This part is damaged.')
  await query(
    'INSERT INTO room_parts(pack_id,n,data) VALUES($1,$2,$3) ON CONFLICT(pack_id,n) DO UPDATE SET data=EXCLUDED.data',
    [id, n, data],
  )
}

/** The new room replaces the old one only when every part has arrived. */
export async function finishUpload(userId, id) {
  const parts = await packOf(userId, id, false)
  await transaction(async (client) => {
    const { rows } = await client.query(
      'SELECT COUNT(*)::int AS count FROM room_parts WHERE pack_id=$1',
      [id],
    )
    if (rows[0].count !== parts.length) throw wrong('Some parts have not arrived yet.')
    await client.query('DELETE FROM room_packs WHERE user_id=$1 AND id<>$2', [userId, id])
    await client.query('UPDATE room_packs SET ready=TRUE WHERE id=$1', [id])
  })
}

export async function partOf(userId, id, part) {
  const n = partNumber(part, await packOf(userId, id, true))
  const { rows } = await query('SELECT data FROM room_parts WHERE pack_id=$1 AND n=$2', [id, n])
  if (!rows[0]) throw missing()
  return rows[0].data
}

/** The body of a request as bytes, no longer than `max`. */
export async function readBytes(req, max = PART_SIZE) {
  const large = () => new ApiError(413, 'Request is too large.', 'BODY_TOO_LARGE')
  if (Number(req.headers.get('content-length')) > max) throw large()
  const chunks = []
  let length = 0
  for await (const chunk of req.body ?? []) {
    length += chunk.byteLength
    if (length > max) throw large()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
