// A room travels in parts: the hosting does not take or send more than a few megabytes at once.
import { api } from '@/lib/client'
import { openPack } from './pack.mjs'

/** Downloads the room `{ id, parts: [bytes, …] }` and opens it. */
export async function fetchPack({ id, parts }, { signal, onProgress }) {
  const all = parts.reduce((sum, size) => sum + size, 0),
    whole = new Uint8Array(all)
  let got = 0
  await Promise.all(
    parts.map(async (size, n) => {
      const answer = await fetch(`/api/room/${id}/${n}`, { signal, credentials: 'same-origin' })
      if (!answer.ok) throw new Error(`HTTP ${answer.status}`)
      const reader = answer.body.getReader(),
        start = parts.slice(0, n).reduce((sum, size) => sum + size, 0)
      let at = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (at + value.byteLength > size) throw new Error('WRONG_SIZE')
        whole.set(value, start + at)
        at += value.byteLength
        got += value.byteLength
        onProgress?.(got / all)
      }
      if (at !== size) throw new Error('WRONG_SIZE')
    }),
  )
  return openPack(whole.buffer)
}

/**
 * Uploads a room file. It ends with its own passport: the signed list of parts (JSON) and the
 * length of that list in the last four bytes.
 */
export async function sendPack(file, onProgress) {
  const tail = new DataView(await file.slice(-4).arrayBuffer()),
    length = file.size > 4 ? tail.getUint32(0, true) : 0
  let passport
  try {
    passport = JSON.parse(await file.slice(file.size - 4 - length, file.size - 4).text())
    if (!Array.isArray(passport.parts)) throw new Error()
  } catch {
    throw Object.assign(new Error('NOT_A_ROOM'), { code: 'NOT_A_ROOM' })
  }
  const { id } = await api('/api/room', { method: 'POST', body: passport })
  let at = 0
  for (const [n, { size }] of passport.parts.entries()) {
    const answer = await fetch(`/api/room/${id}/${n}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file.slice(at, at + size),
    })
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`)
    at += size
    onProgress(at / (file.size - 4 - length))
  }
  await api(`/api/room/${id}`, { method: 'POST' })
}
