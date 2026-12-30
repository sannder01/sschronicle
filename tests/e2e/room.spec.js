import { test, expect } from '@playwright/test'
import { baseURL, call, client, login } from './helpers'

// loaded inside: Playwright turns the specs into CommonJS, these files are ES modules
const makeRoom = async (...args) =>
  (await import('../../scripts/testing/room.mjs')).testRoom(...args)
const META = { size: { w: 3, l: 4, h: 2.5 }, start: [1, 1, 0, 0], views: [], probes: {} }
const BIG = 3 * 1024 * 1024 + 50

const put = (api, path, data) =>
  api.fetch(path, {
    method: 'PUT',
    data,
    headers: { 'Content-Type': 'application/octet-stream' },
  })
async function upload(api, { pieces, passport }) {
  const { id } = await call(api, '/api/room', 'POST', passport, 201)
  for (const [n, piece] of pieces.entries())
    expect((await put(api, `/api/room/${id}/${n}`, piece)).status()).toBe(200)
  await call(api, `/api/room/${id}`, 'POST')
  return id
}

test('a room is stored in parts and only its owner can read it', async ({ playwright }) => {
  const a = await client(playwright, 'a'),
    b = await client(playwright, 'b'),
    nobody = await playwright.request.newContext({ baseURL })
  const first = await makeRoom(META, { room: new Uint8Array(BIG).fill(7) })
  const id = await upload(a, first)
  expect(await call(a, '/api/room')).toEqual({ id, parts: first.pieces.map((p) => p.length) })
  expect((await call(a, '/api/profile')).room).toBe(true)

  const answer = await a.get(`/api/room/${id}/1`)
  expect(Buffer.compare(await answer.body(), first.pieces[1])).toBe(0)
  expect(answer.headers()['cache-control']).toContain('private')

  await call(b, '/api/room', 'GET', undefined, 404)
  await call(b, `/api/room/${id}/0`, 'GET', undefined, 404)
  await call(b, `/api/room/${id}`, 'POST', undefined, 404)
  expect((await call(b, '/api/profile')).room).toBe(false)
  for (const path of ['/api/room', `/api/room/${id}/0`])
    expect((await nobody.get(path)).status()).toBe(401)

  // the next room takes the place of the old one
  const next = await upload(a, await makeRoom(META, { room: new Uint8Array(20).fill(1) }))
  expect((await call(a, '/api/room')).id).toBe(next)
  await call(a, `/api/room/${id}/0`, 'GET', undefined, 404)
  await Promise.all([a.dispose(), b.dispose(), nobody.dispose()])
})

test('nothing is stored without the signature or in place of the signed parts', async ({
  playwright,
}) => {
  const a = await client(playwright, 'a')
  const { pieces, passport } = await makeRoom(META, { room: new Uint8Array(BIG).fill(3) })
  const before = await a.get('/api/room').then((answer) => answer.text())
  const [part, ...rest] = passport.parts
  for (const [body, status] of [
    [{}, 400],
    [{ ...passport, parts: [] }, 400],
    [{ ...passport, signature: undefined }, 400],
    [{ ...passport, signature: 'AAAA' }, 403],
    [{ ...passport, parts: [{ ...part, size: part.size - 1 }, ...rest] }, 403],
    [{ ...passport, parts: [part] }, 403],
    [{ ...passport, parts: [{ ...part, size: part.size + 1 }, ...rest] }, 400],
  ])
    await call(a, '/api/room', 'POST', body, status)

  const { id } = await call(a, '/api/room', 'POST', passport, 201)
  const other = Buffer.from(pieces[1])
  other[0] ^= 1
  expect((await put(a, `/api/room/${id}/1`, other)).status()).toBe(400)
  expect((await put(a, `/api/room/${id}/1`, Buffer.alloc(BIG))).status()).toBe(413)
  for (const n of ['2', '-1', 'x'])
    expect((await put(a, `/api/room/${id}/${n}`, other)).status()).toBe(404)
  await call(a, `/api/room/${id}`, 'POST', undefined, 400)
  // a half-loaded room is not shown
  expect(await a.get('/api/room').then((answer) => answer.text())).toBe(before)
  await a.dispose()
})

test('the pages: closed to strangers, the owner uploads a file and gets to the room', async ({
  browser,
}) => {
  const guest = await browser.newContext(),
    page = await guest.newPage()
  await page.goto('/room')
  await expect(page).toHaveURL(/\/auth/)
  await guest.close()

  const stranger = await browser.newContext()
  await login(stranger, 'b')
  const closed = await stranger.newPage()
  expect((await closed.goto('/room')).status()).toBe(404)
  await closed.goto('/app')
  await expect(closed.locator('.hub-index-item').first()).toBeVisible()
  await expect(closed.locator('.hub-index-item[data-site="room"]')).toHaveCount(0)
  await stranger.close()

  const mine = await browser.newContext()
  await login(mine, 'a')
  const own = await mine.newPage(),
    policy = []
  own.on('console', (message) => {
    if (/Content Security Policy/.test(message.text())) policy.push(message.text())
  })
  await own.goto('/room/upload')
  const input = own.locator('input[type=file]')
  await input.setInputFiles({ name: 'a.room', mimeType: '', buffer: Buffer.from('not a room') })
  await expect(own.getByText('Это не файл комнаты.')).toBeVisible()
  const { file } = await makeRoom(META, { room: new Uint8Array(BIG) })
  await input.setInputFiles({ name: 'b.room', mimeType: '', buffer: file })
  await expect(own).toHaveURL(/\/room$/)
  // the made-up file has no models inside, so the page says it and offers to try again
  await expect(own.getByText('Комната не открылась')).toBeVisible()
  await expect(own.getByRole('button', { name: 'Попробовать ещё раз' })).toBeVisible()
  await own.getByRole('link', { name: 'В Chronicle' }).click()
  await expect(own.locator('.hub-index-item[data-site="room"]')).toHaveAttribute('href', '/room')
  expect(policy).toEqual([])
  await mine.close()
})
