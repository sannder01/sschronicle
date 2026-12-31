import { test, expect } from '@playwright/test'
import sharp from 'sharp'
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

test('he sits down at the computer: the site takes the whole window, the room waits behind it', async ({
  browser,
  playwright,
}) => {
  const { api, context, page, seen } = await openRoom(browser, playwright),
    html = page.locator('html')
  await press(page, 'Компьютер')
  await expect(page).toHaveURL(/\/app$/)
  await expect(html).toHaveAttribute('data-desk', 'open')
  const site = page.locator('body'),
    { width, height } = page.viewportSize()
  await expect(html).toHaveAttribute('data-desk-full', '')
  await expect(html).not.toHaveAttribute('data-desk-grow')
  await expect(page.locator('.hub-index-item').first()).toBeVisible()
  expect(await site.boundingBox()).toEqual({ x: 0, y: 0, width, height })

  // it can go back to the monitor: the bar waits behind the left edge
  await page.locator('.desk').hover()
  await press(page, 'На монитор')
  await expect(html).not.toHaveAttribute('data-desk-full')
  await expect(html).not.toHaveAttribute('data-desk-grow')
  const inside = await site.boundingBox()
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
  await expect.poll(async () => (await site.boundingBox()).width).toBe(width)
  await page.locator('.desk').hover()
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
  await expect(html).toHaveAttribute('data-desk-full', '')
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

test('the site may be slow, and the room may not come: he is never left before an empty screen', async ({
  browser,
  playwright,
}) => {
  const { api, context, page, seen } = await openRoom(browser, playwright),
    html = page.locator('html'),
    slow = async (path, run) => {
      let go
      const wait = new Promise((done) => (go = done)),
        match = (url) => url.pathname === path
      await page.route(match, async (route) => {
        await wait
        await route.continue().catch(() => {}) // the way there was cancelled
      })
      await run()
      go()
      await page.unroute(match)
    }
  // the site is on its way: the empty window can go to the monitor and back
  await slow('/app', async () => {
    await press(page, 'Компьютер')
    await expect(html).toHaveAttribute('data-desk-full', '', { timeout: 20000 })
    await expect(html).not.toHaveAttribute('data-desk-grow')
    await expect(html).toHaveAttribute('data-desk', 'opening')
    await page.locator('.desk').hover()
    await press(page, 'На монитор')
    await expect(html).not.toHaveAttribute('data-desk-full')
    await expect(html).not.toHaveAttribute('data-desk-grow')
    await press(page, 'На весь экран')
    await expect(html).toHaveAttribute('data-desk-full', '')
    await expect(html).toHaveAttribute('data-desk', 'opening')
  })
  await expect(html).toHaveAttribute('data-desk', 'open', { timeout: 20000 })
  await expect(page.locator('.hub-index-item').first()).toBeVisible()
  await page.evaluate(() => window.next.router.push('/app/tasks'))
  await expect(page).toHaveURL(/\/app\/tasks$/)

  // he gets up, and then goes back in the browser before the room has come
  await slow('/room', async () => {
    await page.locator('.desk').hover()
    await press(page, 'Встать')
    await page.waitForTimeout(400)
    await expect(html).toHaveAttribute('data-desk', 'closing')
    await page.goBack()
    await expect(page).toHaveURL(/\/app$/)
    await expect(html).toHaveAttribute('data-desk', 'open')
    await expect(page.locator('.hub-index-item').first()).toBeVisible()
  })
  await page.locator('.desk').hover()
  await press(page, 'Встать')
  await expect(page.locator('.room-bar')).toBeVisible({ timeout: 20000 })
  await expect(html).not.toHaveAttribute('data-desk')
  expect(seen).toEqual({ parts: 1, errors: [] })
  await Promise.all([context.close(), api.dispose()])
})

const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Qyzylorda' }).format()
const dayBefore = (day) => new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10)
const livePages = (page) => page.locator('.diary-page[data-shown]')
async function openDiary(page, pages = 2) {
  await press(page, 'Дневник')
  await expect(livePages(page)).toHaveCount(pages, { timeout: 40000 })
}

test('the diary on the desk is one 3D book: he writes in it, turns its sheets and shuts it', async ({
  browser,
  playwright,
}) => {
  const { api, context, page, seen } = await openRoom(browser, playwright),
    text = page.getByRole('textbox', { name: 'Запись в дневнике' }),
    words = `Пишу за белым столом, WASD ${Date.now()}`
  await openDiary(page)
  // the pages lie on the sheets of the book, seen at an angle, and the room is behind them
  await expect(page.locator('.room canvas')).toBeVisible()
  const [left, right] = await Promise.all(
    ['left', 'right'].map((side) => page.locator(`.diary-page[data-side=${side}]`).boundingBox()),
  )
  expect(left.x).toBeGreaterThan(0)
  expect(right.x + right.width).toBeLessThan(page.viewportSize().width)
  expect(Math.abs(left.x + left.width - right.x)).toBeLessThan(4)
  expect(
    await page
      .locator('.diary-page')
      .first()
      .evaluate((one) => one.style.transform),
  ).toMatch(/^matrix3d/)

  // the pen is already at the paper
  await expect(text).toBeFocused()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(words)
  await expect
    .poll(async () => JSON.stringify(await call(api, `/api/diary/${today()}`)))
    .toContain(words)
  await expect(page.locator('.diary-status')).toHaveText('Сохранено')

  // another day comes with a sheet, two quick presses are two days, and the way back is one press
  await press(page, 'Предыдущий день')
  await press(page, 'Предыдущий день')
  await expect(page.getByRole('button', { name: 'К сегодня' })).toBeVisible({ timeout: 20000 })
  const before = new Date(Date.parse(today()) - 2 * 864e5).getUTCDate()
  await expect(page.locator('.diary-page[data-side=left] .diary-date')).toContainText(
    String(before),
    { timeout: 40000 },
  )
  await expect(page.getByText(words)).toHaveCount(0)
  await press(page, 'К сегодня')
  await expect(text).toContainText(words, { timeout: 40000 })
  await expect(livePages(page)).toHaveCount(2, { timeout: 40000 })

  await text.click()
  await page.keyboard.press('Escape')
  await expect(livePages(page)).toHaveCount(0)
  await expect(page.locator('.room-bar')).toBeVisible({ timeout: 40000 })
  expect(seen.errors).toEqual([])
  await Promise.all([context.close(), api.dispose()])
})

test('a page of the diary is not lost without a connection, and a note keeps its words', async ({
  browser,
  playwright,
}) => {
  const { api, context, page, seen } = await openRoom(browser, playwright),
    path = `/api/diary/${today()}`,
    stamp = Date.now()
  await openDiary(page)
  await press(page, 'Приклеить записку')
  await page.keyboard.type(`Записка ${stamp}`)
  const grip = page.getByRole('button', { name: 'Перетащить записку' }).last(),
    from = await grip.boundingBox()
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x - 40, from.y + 90, { steps: 4 })
  await page.mouse.up()
  await expect(page.getByRole('textbox', { name: 'Текст записки' }).last()).toHaveValue(
    `Записка ${stamp}`,
  )
  await expect.poll(async () => JSON.stringify(await call(api, path))).toContain(`${stamp}`)

  // the server cannot be reached: he shuts the book, and the room still tells about it
  await page.route(`**${path}`, (route) =>
    route.request().method() === 'PUT' ? route.abort() : route.continue(),
  )
  await page.getByRole('textbox', { name: 'Запись в дневнике' }).click()
  await page.keyboard.type(`Без связи ${stamp}`)
  await page.keyboard.press('Escape')
  await expect(page.locator('.room-bar')).toBeVisible({ timeout: 40000 })
  await expect(page.getByRole('alert').filter({ hasText: 'не сохранена' })).toBeVisible()
  await page.unroute(`**${path}`)
  await press(page, 'Сохранить ещё раз')
  await expect(page.getByRole('alert').filter({ hasText: 'не сохранена' })).toHaveCount(0)
  expect(JSON.stringify(await call(api, path))).toContain(`Без связи ${stamp}`)
  expect(seen.errors).toEqual([])
  await Promise.all([context.close(), api.dispose()])
})

test('every page that could not be saved waits for him, even when the browser keeps no drafts', async ({
  browser,
  playwright,
}) => {
  const { api, context, page, seen } = await openRoom(browser, playwright),
    days = [today(), dayBefore(today())],
    words = days.map((day) => `Без связи ${day} ${Date.now()}`),
    text = page.getByRole('textbox', { name: 'Запись в дневнике' }),
    alert = page.locator('.diary-trouble'),
    write = async (line) => {
      await expect(livePages(page)).toHaveCount(2, { timeout: 40000 })
      await text.click()
      await page.keyboard.press('Control+End')
      await page.keyboard.type(line)
      await expect(page.locator('.diary-status')).toHaveText('Не сохранено', { timeout: 20000 })
    }
  await openDiary(page)
  // a page with many pictures does not fit into the memory of the browser
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  await page.route('**/api/diary/2*', (route) =>
    route.request().method() === 'PUT' ? route.abort() : route.continue(),
  )
  await write(words[0])
  await press(page, 'Предыдущий день')
  await expect(alert).toContainText('Страница за', { timeout: 20000 })
  await write(words[1])
  // he shuts the book and opens it again: the pages are still here
  await page.keyboard.press('Escape')
  await expect(page.locator('.room-bar')).toBeVisible({ timeout: 40000 })
  await expect(alert).toContainText('Страницы не сохранены')
  await openDiary(page)
  await expect(text).toContainText(words[1])
  await press(page, 'Следующий день')
  await expect(text).toContainText(words[0], { timeout: 40000 })

  await page.unroute('**/api/diary/2*')
  await press(page, 'Сохранить ещё раз')
  await expect(alert).toHaveCount(0)
  for (const [i, day] of days.entries())
    expect(JSON.stringify(await call(api, `/api/diary/${day}`))).toContain(words[i])
  expect(seen.errors).toEqual([])
  await Promise.all([context.close(), api.dispose()])
})

test('the book of the diary bears hurried hands', async ({ browser, playwright }) => {
  test.setTimeout(180000)
  const { api, context, page, seen } = await openRoom(browser, playwright),
    before = dayBefore(today()),
    strokes = async (day) => (await call(api, `/api/diary/${day}`)).document.strokes.length,
    counts = () => Promise.all([strokes(today()), strokes(before)]),
    date = page.locator('.diary-page[data-side=left] .diary-date'),
    showsDay = (day) =>
      expect(date).toContainText(String(Number(day.slice(8))), { timeout: 40000 }),
    step = (name) =>
      page.evaluate((label) => document.querySelector(`[aria-label="${label}"]`).click(), name)
  await openDiary(page)

  // the arrow is pressed while a line is being drawn: the line stays on its own day
  const [first, second] = await counts(),
    field = await page.locator('.diary-page[data-side=left] .diary-drawing').boundingBox(),
    [x, y] = [field.x + field.width / 3, field.y + field.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 40, y + 12, { steps: 5 })
  await page.keyboard.press('ArrowLeft')
  await showsDay(before)
  await page.mouse.up()
  await expect.poll(counts, { timeout: 20000 }).toEqual([first + 1, second])

  // a link comes into the text where the cursor stands
  await expect(livePages(page)).toHaveCount(2, { timeout: 40000 })
  await page.getByRole('textbox', { name: 'Запись в дневнике' }).click()
  await press(page, 'Ещё для текста')
  await page.getByRole('textbox', { name: 'Адрес ссылки' }).fill('example.com/room')
  await press(page, 'Вставить')
  await expect(page.locator('.diary-prose a[href="https://example.com/room"]')).toHaveCount(1)

  // the button of the mouse was let go where the page could not see it: the sheet falls back
  const edge = await page.locator('.diary-page[data-side=right] .diary-edge').boundingBox(),
    [side, middle] = [edge.x + edge.width / 2, edge.y + edge.height / 2]
  for (const lose of [
    () => window.dispatchEvent(new Event('blur')),
    () =>
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'mouse' })),
  ]) {
    await expect(livePages(page)).toHaveCount(2, { timeout: 40000 })
    await page.mouse.move(side, middle)
    await page.mouse.down()
    await page.mouse.move(side - 20, middle, { steps: 4 })
    await expect(livePages(page)).toHaveCount(0)
    await page.evaluate(lose)
    await expect(livePages(page)).toHaveCount(2, { timeout: 40000 })
    await page.mouse.up()
    expect(await page.evaluate(() => String(getSelection()))).toBe('')
  }
  await showsDay(before)

  // presses at any moment, also in the short while when the page comes on the paper
  let day = before
  for (const pause of [0, 40, 700, 15, 900, 1000, 1100, 5]) {
    await step('Предыдущий день')
    day = dayBefore(day)
    await page.waitForTimeout(pause)
  }
  await showsDay(day)
  await expect(livePages(page)).toHaveCount(2, { timeout: 40000 })
  await expect(page.locator('.diary-ui')).toHaveAttribute('data-stage', 'open')

  // he shuts the book while its sheet is in the air
  await step('Следующий день')
  await page.waitForTimeout(150)
  await step('Закрыть дневник')
  await expect(page.locator('.room-bar')).toBeVisible({ timeout: 40000 })
  await openDiary(page)
  await showsDay(today())
  expect(seen.errors).toEqual([])
  await Promise.all([context.close(), api.dispose()])
})

test('a photo goes to the day it was chosen for, even when he turns the page at once', async ({
  browser,
  playwright,
}) => {
  const { api, context, page, seen } = await openRoom(browser, playwright),
    before = dayBefore(today()),
    paint = (background) => sharp({ create: { width: 90, height: 60, channels: 3, background } }),
    old = {
      id: 'old',
      name: 'old.jpg',
      src: `data:image/jpeg;base64,${(await paint('#a33').jpeg().toBuffer()).toString('base64')}`,
      width: 90,
      height: 60,
    },
    photosOf = async (day) => (await call(api, `/api/diary/${day}`)).document.photos.map(nameOf),
    nameOf = ({ name }) => name
  const { document, version } = await call(api, `/api/diary/${before}`)
  await call(api, `/api/diary/${before}`, 'PUT', {
    version,
    document: { ...document, photos: [old] },
  })

  await openDiary(page)
  // a big photo takes a second or two
  await page.evaluate(() => {
    const { decode } = HTMLImageElement.prototype
    HTMLImageElement.prototype.decode = async function () {
      if (this.src.startsWith('blob:')) await new Promise((done) => setTimeout(done, 2500))
      return decode.call(this)
    }
  })
  const buffer = await paint('#3a6').png().toBuffer()
  await page
    .getByLabel('Выбрать фотографии')
    .setInputFiles({ name: 'new.png', mimeType: 'image/png', buffer })
  await press(page, 'Предыдущий день')
  await expect(page.locator('.diary-page[data-side=left] img')).toHaveCount(1, { timeout: 20000 })
  await expect.poll(() => photosOf(today()), { timeout: 20000 }).toContain('new.png')
  expect(await photosOf(before)).toEqual(['old.jpg'])
  await expect(page.locator('.diary-page[data-side=left] img')).toHaveCount(1)
  expect(seen.errors).toEqual([])
  await Promise.all([context.close(), api.dispose()])
})

test('on a phone the diary is read page by page, and nothing sticks out', async ({
  browser,
  playwright,
}) => {
  const { api, context, page, seen } = await openRoom(browser, playwright, {
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    }),
    side = (name) => page.locator(`.diary-page[data-side=${name}]`),
    inView = async (name) => {
      const { x, width } = await side(name).boundingBox()
      return x > -2 && x + width < 392
    }
  await openDiary(page)
  expect(await inView('right')).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)

  await press(page, 'День')
  await expect.poll(() => inView('left'), { timeout: 40000 }).toBe(true)
  await expect(side('right')).toHaveAttribute('inert', '')
  await page.getByRole('button', { name: 'Спокойно' }).tap()
  await expect
    .poll(async () => (await call(api, `/api/diary/${today()}`)).document.mood)
    .not.toBeNull()

  await press(page, 'Закрыть дневник')
  await expect(page.locator('.room-bar')).toBeVisible({ timeout: 40000 })
  expect(seen.errors).toEqual([])
  await Promise.all([context.close(), api.dispose()])
})
