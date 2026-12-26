import { test, expect } from '@playwright/test'
import { baseURL, login, client, call, unique } from './helpers'

// Blair's account, like the other style specs, so nobody else sees the app change
test.beforeEach(async ({ context, playwright }) => {
  await login(context, 'b')
  const api = await client(playwright, 'b')
  await call(api, '/api/profile', 'PATCH', { settings: { style: 'matter', animations: true } })
  await api.dispose()
})
test.afterEach(async ({ playwright }) => {
  const api = await client(playwright, 'b')
  await call(api, '/api/profile', 'PATCH', { settings: { style: 'soft' } })
  await api.dispose()
})
const watch = (page) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  return errors
}
const noSideways = async (page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)

test('one canvas lives through every page, and the page never waits for it', async ({ page }) => {
  const errors = watch(page)
  await page.goto('/app')
  await expect(page.locator('html')).toHaveAttribute('data-style', 'matter')
  const canvas = page.locator('.matter-canvas')
  await expect(canvas).toHaveAttribute('data-ready', /webgl|still/)
  await canvas.evaluate((node) => (node.kept = true))
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  // four main spaces in the header, the rest behind "All"
  const nav = page.locator('.matter-nav')
  await expect(nav.getByRole('link')).toHaveCount(4)
  await nav.getByRole('link', { name: 'Задачи' }).click()
  await expect(page).toHaveURL(/\/app\/tasks$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Задачи' })).toBeVisible()

  // every space: opens over the page, leads on, closes with Escape
  const all = nav.getByRole('button', { name: 'Все разделы' })
  await all.click()
  const list = page.getByRole('list', { name: 'Все разделы' })
  await expect(list.getByRole('link', { name: 'Задачи' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(all).toBeFocused()
  await all.click()
  await list.getByRole('link', { name: 'Привычки' }).click()
  await expect(page).toHaveURL(/\/app\/habits$/)
  await expect(list).toHaveCount(0)

  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'Задачи' })).toBeVisible()
  expect(await canvas.evaluate((node) => node.kept)).toBe(true)
  await expect(page.locator('canvas.matter-canvas')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('“+” adds a task from anywhere, Home shows it and marks it done', async ({
  page,
  playwright,
}) => {
  const errors = watch(page)
  const title = unique('Дело из любого места')
  await page.goto('/app/progress')
  await page.getByRole('button', { name: 'Новое' }).click()
  const dialog = page.getByRole('dialog', { name: 'Новое' })
  await expect(dialog.getByRole('textbox')).toBeFocused()
  await page.keyboard.type(`${title} сегодня 00:01`)
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()

  await page.goto('/app')
  const row = page.locator('.mh-tasks .task-row').filter({ hasText: title })
  await expect(row).toBeVisible()
  // the crystal grows by it: the counts are asked again
  const counted = page.waitForResponse(
    async (answer) =>
      answer.url().endsWith('/api/hub') && (await answer.json()).tasks.done_today > 0,
  )
  await row.getByRole('button', { name: /Выполнить|Завершить/ }).click()
  await expect(row).toHaveCount(0)
  await counted

  // the same button starts something else in its own space
  await page.getByRole('button', { name: 'Новое' }).click()
  await dialog.getByRole('button', { name: 'Привычка' }).click()
  await expect(page).toHaveURL(/\/app\/habits$/)
  await expect(page.getByRole('dialog')).toBeVisible()

  const api = await client(playwright, 'b')
  for (const task of (await call(api, '/api/tasks')).filter((item) => item.title === title))
    await call(api, `/api/tasks/${task.id}`, 'DELETE')
  await api.dispose()
  expect(errors).toEqual([])
})

test('habits, schedule and calendar work under their forms', async ({ page, playwright }) => {
  const errors = watch(page)
  const api = await client(playwright, 'b')
  const name = unique('Привычка волны')
  const habit = await call(api, '/api/habits', 'POST', { name, frequency: 'daily' }, 201)
  await page.goto('/app/habits')
  const mark = page.getByRole('button', { name: `Выполнить: ${name}` })
  await mark.click()
  await expect(page.getByRole('button', { name: `Отменить: ${name}` })).toBeVisible()
  await expect(page.locator('.habits-stage')).toBeVisible()

  const title = unique('Дело на табло')
  const entries = await call(
    api,
    '/api/timetable',
    'POST',
    {
      title,
      kind: 'study',
      start_min: 600,
      end_min: 660,
      room: '7',
      weekdays: [1, 2, 3, 4, 5, 6, 7],
    },
    201,
  )
  await page.goto('/app/schedule')
  // the words under the board say what its digits are about
  await expect(page.locator('.tt-board-note')).toContainText(title)
  await expect(page.locator('.tt-board-note')).toContainText('до начала')

  await page.goto('/app/calendar')
  await expect(page.locator('.calendar-stage')).toBeVisible()
  await page.locator('.calendar-day:not(.outside) .calendar-open').first().click()
  await expect(page).toHaveURL(/date=\d{4}-\d\d-01$/)

  await call(api, `/api/habits/${habit.id}`, 'DELETE')
  for (const entry of [entries].flat()) await call(api, `/api/timetable/${entry.id}`, 'DELETE')
  await api.dispose()
  expect(errors).toEqual([])
})

test('notes, diary and learning: the form stands beside the words', async ({
  page,
  playwright,
}) => {
  const errors = watch(page)
  const api = await client(playwright, 'b')
  const title = unique('Тема среди звёзд')
  const map = await call(api, '/api/learning/maps', 'POST', { title }, 201)
  const canvas = page.locator('.matter-canvas')

  // the frame goes around the sheet; the menu of the note opens over the text
  await page.goto('/app/notes')
  await page.getByRole('button', { name: 'Новая заметка' }).first().click()
  const field = page.locator('.notes-title-input')
  await field.fill(unique('Заметка в рамке'))
  const [frame, box] = [await page.locator('.notes-frame').boundingBox(), await field.boundingBox()]
  expect(frame.x).toBeLessThan(box.x)
  expect(frame.x + frame.width).toBeGreaterThan(box.x + box.width)
  await expect(canvas).toHaveAttribute('data-form', 'notes')

  await page.goto('/app/diary')
  await expect(page.locator('.diary-stage')).toBeVisible()
  await page.getByRole('button', { name: 'Предыдущий день' }).click()
  await expect(page).toHaveURL(/day=\d{4}-\d\d-\d\d$/)
  await expect(canvas).toHaveAttribute('data-form', 'diary')

  await page.goto('/app/learning')
  await page.locator('.lm-grid').getByRole('link', { name: title }).click()
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await expect(page.locator('.lm-stage')).toBeVisible()
  await expect(canvas).toHaveAttribute('data-form', 'learning')

  await call(api, `/api/learning/maps/${map.id}`, 'DELETE')
  await api.dispose()
  expect(errors).toEqual([])
})

test('challenges, experiments, progress, board and profile keep what they could', async ({
  page,
  playwright,
}) => {
  const errors = watch(page)
  const api = await client(playwright, 'b')
  const canvas = page.locator('.matter-canvas')
  const title = unique('Башня из дней'),
    { timezone } = (await call(api, '/api/profile')).settings,
    today = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date())
  const challenge = await call(
    api,
    '/api/challenges',
    'POST',
    { title, name: title, duration: 10, start_date: today },
    201,
  )
  await page.goto('/app/challenges')
  await expect(canvas).toHaveAttribute('data-form', 'challenges')
  const card = page.locator('.challenge-card').filter({ hasText: title })
  await expect(card).toContainText('Осталось 10 дней')
  await card.click()
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await expect(page.locator('.towers-stage')).toBeVisible()
  await page.getByRole('button', { name: 'Отметить сегодня' }).click()
  await page.getByRole('button', { name: '✓ Выполнено' }).click()
  await page.getByRole('button', { name: 'Сохранить' }).click()
  await expect(page.locator('.challenge-ring')).toContainText('10%')
  await call(api, `/api/challenges/${challenge.id}`, 'DELETE')

  await page.goto('/app/lab')
  await expect(canvas).toHaveAttribute('data-form', 'lab')
  await expect(page.locator('.lab-stage')).toBeVisible()
  await expect(page.getByRole('tab', { name: /Черновики/ })).toBeVisible()

  // a look at another rank and back
  await page.goto('/app/progress')
  await expect(canvas).toHaveAttribute('data-form', 'progress')
  await page.locator('.relic-card').filter({ hasText: 'SSS' }).click()
  await expect(page.locator('.hero-info')).toContainText('РАНГ SSS')
  await page.getByRole('button', { name: 'Вернуться к своему рангу' }).click()

  // the graph keeps its dots, names and keyboard under the atoms
  const name = unique('Папка-атом')
  const folder = await call(api, '/api/folders', 'POST', { name }, 201)
  await page.goto('/app/board')
  await expect(canvas).toHaveAttribute('data-form', 'board')
  await page.getByRole('button', { name }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await call(api, `/api/folders/${folder.id}`, 'DELETE')
  await noSideways(page)

  // the old look comes back with one press
  await page.goto('/app/profile')
  await expect(canvas).toHaveAttribute('data-form', 'profile')
  await page.locator('.style-card').filter({ hasText: 'Мягкий' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-style', 'soft')
  await expect(canvas).toHaveCount(0)
  await api.dispose()
  expect(errors).toEqual([])
})

test('from “Brain” to a desk in “Office”: who waits is named first', async ({
  page,
  playwright,
}) => {
  const errors = watch(page)
  const api = await client(playwright, 'b')
  const device = await call(api, '/api/office/devices', 'POST', { name: 'Тестовый стол' }, 201)
  const outside = await playwright.request.newContext({ baseURL })
  const sent = await outside.post('/api/office/status', {
    headers: { Authorization: 'Bearer ' + device.key },
    data: {
      agents: [
        { id: '00000001-3333-4333-8333-333333333333', ai: 'claude', state: 'working' },
        { id: '00000002-3333-4333-8333-333333333333', ai: 'codex', state: 'waiting' },
      ],
    },
  })
  expect(sent.status()).toBe(200)

  await page.goto('/app/brain')
  await expect(page.locator('.matter-canvas')).toHaveAttribute('data-form', 'brain')
  await page
    .getByRole('list', { name: 'ИИ', exact: true })
    .getByRole('link', { name: /^Claude/ })
    .click()
  await expect(page).toHaveURL(/\/app\/office\?ai=claude$/)
  await expect(page.locator('.matter-canvas')).toHaveAttribute('data-form', 'office')
  await expect(page.locator('.office-now')).toHaveText('Ждёт вас: Codex')
  const rows = page.locator('.office-team button')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('Ждёт ответа')
  // the camera stands at the desk of the one that was asked for
  await expect(rows.filter({ hasText: 'Claude' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(rows.filter({ hasText: 'Claude' })).toHaveAttribute('aria-pressed', 'false')
  await rows.first().click()
  await page.getByRole('button', { name: 'Вся комната' }).click()
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'false')
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'Мозг' })).toBeVisible()

  await call(api, '/api/office/devices?id=' + device.id, 'DELETE')
  await outside.dispose()
  await api.dispose()
  expect(errors).toEqual([])
})

test('Home left alone turns into a sleeping cat and wakes at a touch', async ({ page }) => {
  await page.clock.install()
  await page.goto('/app')
  const canvas = page.locator('.matter-canvas')
  await expect(canvas).toHaveAttribute('data-ready', /webgl|still/)
  await page.clock.fastForward(60_000)
  await page.keyboard.press('Shift')
  await page.clock.fastForward(60_000)
  await expect(canvas).toHaveAttribute('data-form', 'home')
  await page.clock.fastForward(40_000)
  await expect(canvas).toHaveAttribute('data-form', 'cat')
  await page.keyboard.press('Shift')
  await expect(canvas).toHaveAttribute('data-form', 'home')
})

test('the focus timer takes the whole screen and keeps running behind the page', async ({
  page,
}) => {
  const errors = watch(page)
  await page.goto('/app/tasks')
  await page.getByRole('button', { name: 'Таймер фокуса' }).click()
  const over = page.getByRole('dialog', { name: 'Фокус' })
  await expect(over.getByRole('timer')).toContainText('25:00')
  await over.getByRole('radio', { name: '15' }).click()
  await over.getByRole('button', { name: 'Начать' }).click()
  await expect(over.getByRole('timer')).toContainText('14:5')
  // one canvas still, the page under it is hidden and comes back
  await expect(page.locator('canvas.matter-canvas')).toHaveCount(1)
  await expect(page.locator('.main-content')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(over).toHaveCount(0)
  await expect(page.locator('.main-content')).toBeVisible()
  await page.getByRole('button', { name: /^Фокус: 14:/ }).click()
  await over.getByRole('button', { name: 'Сбросить' }).click()
  await expect(over.getByRole('timer')).toContainText('15:00')
  expect(errors).toEqual([])
})

test('the live scene turns into the form of each page', async ({ page }) => {
  const errors = watch(page)
  // there is no video card here: ask for the lightest scene, drawn in software
  await page.addInitScript(() => sessionStorage.setItem('chronicle-matter-level', '0'))
  await page.goto('/app/tasks')
  const canvas = page.locator('.matter-canvas')
  await expect(canvas).toHaveAttribute('data-ready', 'webgl')
  const form = () => canvas.evaluate((node) => [node.matter.form?.name, node.matter.u.uT.value])
  await expect.poll(form).toEqual(['tasks', 1])
  await page.locator('.matter-nav').getByRole('link', { name: 'Заметки' }).click()
  await expect.poll(form).toEqual(['notes', 1])
  expect(errors).toEqual([])
})

test('Matter is what everyone starts with, the old look is one press away', async ({
  page,
  context,
}) => {
  // a choice made on this device before Matter became the default is forgotten once
  await context.addCookies([{ name: 'chronicle-style', value: 'plain', url: baseURL }])
  await page.goto('/app/profile')
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-style', 'matter')
  await page.locator('[data-style-card="soft"]').click()
  await expect(root).toHaveAttribute('data-style', 'soft')
  await expect(page.locator('.matter-canvas')).toHaveCount(0)
  await expect
    .poll(async () =>
      (await context.cookies()).some((c) => c.name === 'chronicle-style-2' && c.value === 'soft'),
    )
    .toBe(true)
  await page.reload()
  await expect(root).toHaveAttribute('data-style', 'soft')
})

test('the sign-in page tries every space on and keeps the way in', async ({ browser }) => {
  const visitor = await browser.newContext({ viewport: { width: 390, height: 844 } }),
    page = await visitor.newPage(),
    errors = watch(page)
  await page.goto(baseURL + '/auth?error=OAuthAccountNotLinked')
  await expect(page.locator('html')).toHaveAttribute('data-style', 'matter')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Chronicle')
  await expect(page.getByRole('button', { name: 'Продолжить с Google' })).toBeVisible()
  await expect(page.getByText('Этот адрес уже связан')).toBeVisible()
  await page.getByRole('button', { name: 'Скрыть' }).click()
  await expect(page.getByText('Этот адрес уже связан')).toHaveCount(0)

  const spaces = page.getByRole('list', { name: 'Разделы Chronicle' })
  await spaces.getByRole('button', { name: 'Дневник' }).click()
  await expect(page.locator('.ml-about')).toContainText('Что на душе')
  await expect(page.locator('.matter-canvas')).toHaveAttribute('data-form', 'diary')
  await noSideways(page)

  await page.getByRole('button', { name: 'Switch to English' }).click()
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
  await page.getByRole('link', { name: 'The whole feed' }).click()
  await expect(page).toHaveURL(/\/lab$/)
  await expect(page.locator('html')).toHaveAttribute('data-style', 'matter')
  await noSideways(page)
  await visitor.close()
  expect(errors).toEqual([])
})

test('the other styles never download the scene', async ({ page, playwright }) => {
  const api = await client(playwright, 'b')
  await call(api, '/api/profile', 'PATCH', { settings: { style: 'soft' } })
  await api.dispose()
  const heavy = []
  page.on('request', (request) => {
    if (/matter_engine|matter\/engine/.test(request.url())) heavy.push(request.url())
  })
  await page.goto('/app')
  await expect(page.locator('html')).toHaveAttribute('data-style', 'soft')
  await expect(page.locator('.hub')).toBeVisible()
  await expect(page.locator('.matter-canvas')).toHaveCount(0)
  expect(heavy).toEqual([])
})

test('without WebGL the shape is a still picture and everything works', async ({ page }) => {
  const errors = watch(page)
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return /webgl/.test(kind) ? null : get.call(this, kind, ...rest)
    }
  })
  await page.goto('/app/tasks')
  await expect(page.locator('.matter-canvas')).toHaveAttribute('data-ready', 'still')
  await page.locator('.matter-nav').getByRole('link', { name: 'Главная' }).click()
  await expect(page).toHaveURL(/\/app$/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(errors).toEqual([])
})

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('the bar, the menu and “+” sit under the thumb', async ({ page }) => {
    const errors = watch(page)
    await page.goto('/app')
    const bar = page.locator('.matter-bar')
    await expect(bar).toBeVisible()
    await noSideways(page)
    await bar.getByRole('link', { name: 'Задачи' }).tap()
    await expect(page).toHaveURL(/\/app\/tasks$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Задачи' })).toBeVisible()
    await noSideways(page)
    await bar.getByRole('button', { name: 'Все разделы' }).tap()
    const list = page.getByRole('list', { name: 'Все разделы' })
    await expect(list.getByRole('link', { name: 'Дневник' })).toBeInViewport()
    await noSideways(page)
    await page.getByRole('button', { name: 'Закрыть' }).tap()
    await page.locator('.matter-thumb').tap()
    await expect(page.getByRole('dialog', { name: 'Новое' })).toBeVisible()
    expect(errors).toEqual([])
  })
})
