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

/** The page of a whole made-up room, see scripts/testing/room-scene.mjs. */
async function openRoom(browser, playwright, look = {}) {
  const { boxRoom } = await import('../../scripts/testing/room-scene.mjs'),
    api = await client(playwright, 'a')
  await upload(api, await makeRoom(...(await boxRoom())))
  // the same page in fewer dots: the machine of the checks draws without a video card
  const context = await browser.newContext({ deviceScaleFactor: 0.4, ...look }),
    page = await context.newPage(),
    seen = { parts: 0, errors: [] }
  await login(context, 'a')
  page.on('request', (request) => (seen.parts += /\/api\/room\/[^/]+\/\d/.test(request.url())))
  page.on('pageerror', (error) => seen.errors.push(String(error)))
  await page.goto('/room')
  await expect(page.locator('.room')).toHaveAttribute('data-state', 'ready', { timeout: 60000 })
  return { api, context, page, seen }
}
const press = (page, name) => page.getByRole('button', { name, exact: true }).click()

test('he sits down at the computer: the site is on the monitor, the room waits behind it', async ({
  browser,
  playwright,
}) => {
  const { api, context, page, seen } = await openRoom(browser, playwright),
    html = page.locator('html')
  await press(page, 'Компьютер')
  await expect(page).toHaveURL(/\/app$/)
  await expect(html).toHaveAttribute('data-desk', 'open')
  const site = page.locator('body'),
    inside = await site.boundingBox(),
    { width, height } = page.viewportSize()
  expect(inside.width).toBeLessThan(width)
  expect(inside.y + inside.height).toBeLessThan(height)
  expect(inside.width / inside.height).toBeCloseTo(width / height, 1)

  // the site scrolls inside its window, and its parts that follow the scroll know it
  await expect(page.locator('.hub-index-item').first()).toBeAttached()
  await page.mouse.move(width / 2, height / 2)
  await page.mouse.wheel(0, 300)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100)
  await page.locator('.site-fab-button').click()
  await page.locator('.site-fab a[href="/app/tasks"]').click()
  await expect(page).toHaveURL(/\/app\/tasks$/)
  await expect(html).toHaveAttribute('data-desk', 'open')
  expect(await page.evaluate(() => window.scrollY)).toBe(0)

  await press(page, 'На весь экран')
  expect((await site.boundingBox()).width).toBe(width)
  await press(page, 'На монитор')
  await press(page, 'Встать')
  await expect(page).toHaveURL(/\/room$/)
  await expect(page.locator('.room-bar')).toBeVisible()
  await expect(html).not.toHaveAttribute('data-desk')
  // it is the same room: nothing was loaded for the second time
  expect(seen).toEqual({ parts: 1, errors: [] })
  await expect(page.locator('canvas')).toHaveCount(1)

  // the room sleeps under the whole site, and the browser's own way back wakes it
  await press(page, 'Компьютер')
  await expect(html).toHaveAttribute('data-desk', 'open')
  await press(page, 'На весь экран')
  await page.goBack()
  await expect(page.locator('.room-bar')).toBeVisible()
  await expect(html).not.toHaveAttribute('data-desk')
  expect(seen).toEqual({ parts: 1, errors: [] })

  // a page that is not the site has no monitor around it
  await press(page, 'Компьютер')
  await expect(html).toHaveAttribute('data-desk', 'open')
  await page.evaluate(() => window.next.router.push('/room/upload'))
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(html).not.toHaveAttribute('data-desk')
  await expect(page.locator('html > canvas')).toHaveCount(0)

  // the usual way back leaves nothing of the room behind
  await page.goto('/room')
  await expect(page.locator('.room')).toHaveAttribute('data-state', 'ready')
  const canvas = await page.locator('.room canvas').elementHandle()
  await page.getByRole('link', { name: 'В Chronicle' }).click()
  await expect(page).toHaveURL(/\/app$/)
  await expect(html).not.toHaveAttribute('data-desk')
  await expect(page.locator('html > canvas, .room canvas')).toHaveCount(0)
  // nor in the memory of the video card
  await expect
    .poll(() => canvas.evaluate((element) => element.getContext('webgl2').isContextLost()))
    .toBe(true)
  expect(await page.evaluate(() => getComputedStyle(document.body).transform)).toBe('none')
  await Promise.all([context.close(), api.dispose()])
})

test('the diary on the white desk is the real one', async ({ browser, playwright }) => {
  const { api, context, page, seen } = await openRoom(browser, playwright),
    book = page.locator('.solo[data-shown]'),
    words = `Пишу за белым столом, WASD ${Date.now()}`
  await press(page, 'Дневник')
  await expect(book).toBeVisible({ timeout: 40000 })
  await page.locator('.page-words [contenteditable]').first().click()
  await page.keyboard.type(words)
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Qyzylorda' }).format()
  await expect
    .poll(async () => JSON.stringify(await call(api, `/api/diary/${today}`)))
    .toContain(words)

  await page.keyboard.press('Escape')
  await press(page, 'Закрыть дневник')
  await expect(book).toHaveCount(0)
  await expect(page.locator('.room-bar')).toBeVisible()
  expect(seen.errors).toEqual([])

  // on a phone there is one page, and nothing sticks out
  await page.setViewportSize({ width: 390, height: 844 })
  await press(page, 'Дневник')
  await expect(book).toBeVisible()
  await expect(page.locator('.page-words').getByText(words)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await Promise.all([context.close(), api.dispose()])
})
