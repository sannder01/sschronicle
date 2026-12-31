// The file of a room: "ROOM", the length of the header (uint32, little endian), the header (JSON:
// meta and where each file lies), then the files one after another. It travels in parts, and the
// list of parts is signed, so the site can check who made the file before it stores anything.
export const PART_SIZE = 3 * 1024 * 1024
export const MAX_PARTS = 16
const MAGIC = 0x4d4f4f52 // "ROOM"

/** The text that the owner's computer signs. */
export const signedText = (parts) =>
  'chronicle-room-v1\n' + parts.map(({ size, sha256 }) => `${size}:${sha256}`).join('\n')

/** Takes a pack apart: `{ meta, has(name), file(name) }`. */
export function openPack(buffer) {
  const view = new DataView(buffer)
  if (buffer.byteLength < 8 || view.getUint32(0, true) !== MAGIC) throw new Error('NOT_A_ROOM')
  const start = 8 + view.getUint32(4, true)
  if (start > buffer.byteLength) throw new Error('NOT_A_ROOM')
  const { meta, files } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, start - 8)))
  return {
    meta,
    has: (name) => name in files,
    file(name) {
      const place = files[name]
      if (!place) throw new Error(`NO_FILE ${name}`)
      return buffer.slice(start + place[0], start + place[0] + place[1])
    },
  }
}

/** The other way round: `files` is `{ name: Uint8Array }`. */
export function makePack(meta, files) {
  const places = {}
  let at = 0
  for (const [name, data] of Object.entries(files)) {
    places[name] = [at, data.byteLength]
    at += data.byteLength
  }
  const header = new TextEncoder().encode(JSON.stringify({ meta, files: places }))
  const pack = new Uint8Array(8 + header.byteLength + at),
    view = new DataView(pack.buffer)
  view.setUint32(0, MAGIC, true)
  view.setUint32(4, header.byteLength, true)
  pack.set(header, 8)
  at = 8 + header.byteLength
  for (const data of Object.values(files)) {
    pack.set(data, at)
    at += data.byteLength
  }
  return pack
}
