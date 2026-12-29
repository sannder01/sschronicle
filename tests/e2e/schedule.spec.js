import { test, expect } from '@playwright/test'
import { login, client, call, unique } from './helpers'

test.beforeEach(async ({ context }) => login(context))

const SHOTS = process.env.SCHEDULE_SHOTS // optional folder for screenshots

test('daily schedule: weekly items on several days, edit, copy, overlap, done marks, delete', async ({
  page,
  playwright,
}) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const api = await client(playwright)
  for (const e of await call(api, '/api/timetable'))
    await call(api, '/api/timetable/' + e.id, 'DELETE')
  const title = unique('Учёба')

  // desktop: add one class on Monday and Wednesday at once
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/app/schedule')
  await expect(page.getByRole('heading', { name: 'Расписание дня', exact: true })).toBeVisible()
  // the computer starts on the phone-style day; the week grid is one click away
  await expect(page.locator('.tt-tabs')).toHaveCount(0) // empty routine: no toggle, no tabs yet
  await page.getByRole('button', { name: 'Добавить дело' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Что делаю' }).fill(title)
  await dialog.getByRole('radio', { name: 'Учёба' }).click()
  // the new class starts on today's weekday; make exactly Monday and Wednesday selected
  for (const day of [
    'Понедельник',
    'Вторник',
    'Среда',
    'Четверг',
    'Пятница',
    'Суббота',
    'Воскресенье',
  ]) {
    const chip = dialog.getByRole('button', { name: day, exact: true })
    const want = day === 'Понедельник' || day === 'Среда'
    if (((await chip.getAttribute('aria-pressed')) === 'true') !== want) await chip.click()
  }
  await dialog.getByLabel('Начало').fill('10:00')
  await dialog.getByRole('button', { name: '1 ч 30 мин' }).click()
  await dialog.getByRole('textbox', { name: 'Место' }).fill('C1.3.305')
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(dialog).toHaveCount(0)

  const saved = (await call(api, '/api/timetable')).filter((e) => e.title === title)
  expect(saved.map((e) => [e.weekday, e.start_min, e.end_min, e.kind, e.room])).toEqual([
    [1, 600, 690, 'study', 'C1.3.305'],
    [3, 600, 690, 'study', 'C1.3.305'],
  ])
  const dayView = page.getByRole('button', { name: 'День', exact: true })
  await expect(dayView).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.tt-tabs')).toBeVisible()
  // the switch fits its box instead of shrinking to the global 19px checkbox
  await page.getByRole('button', { name: 'Добавить дело' }).first().click()
  const sw = dialog.getByRole('switch')
  expect((await sw.boundingBox()).width).toBeGreaterThan(40)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Неделя', exact: true }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Неделя', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  const block = page.getByRole('button', {
    name: `Понедельник, 10:00–11:30, ${title}, C1.3.305`,
  })
  await expect(block).toBeVisible()
  await expect(
    page.getByRole('button', { name: new RegExp(`^Среда, 10:00–11:30, ${title}`) }),
  ).toBeVisible()

  // edit Monday: move to 11:00, copy to Saturday; an overlapping class is pointed out
  await call(
    api,
    '/api/timetable',
    'POST',
    { weekdays: [6], start_min: 690, end_min: 720, title: 'Английский', kind: 'study' },
    201,
  )
  await page.reload()
  await page
    .getByRole('button', { name: new RegExp(`^Понедельник, 10:00–11:30, ${title}`) })
    .click()
  await dialog.getByLabel('Начало').fill('11:00')
  await dialog.getByRole('button', { name: 'Копия на Суббота' }).click()
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect
    .poll(async () =>
      (await call(api, '/api/timetable'))
        .filter((e) => e.title === title)
        .map((e) => [e.weekday, e.start_min])
        .sort(),
    )
    .toEqual([
      [1, 660],
      [3, 600],
      [6, 660],
    ])
  await page.getByRole('button', { name: new RegExp(`^Суббота, 11:00–12:30, ${title}`) }).click()
  await expect(dialog.getByRole('status')).toContainText('Английский')
  await page.keyboard.press('Escape')

  // phone: day tabs and cards with the break between classes
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await page.getByRole('tab', { name: /Сб/ }).click()
  const panel = page.getByRole('tabpanel')
  await expect(panel.locator('.tt-card-body', { hasText: title })).toBeVisible()
  await expect(panel.getByText('Пересекается с предыдущим')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)

  // delete with confirmation
  await page.getByRole('tab', { name: /Ср/ }).click()
  await panel.locator('.tt-card-body', { hasText: title }).click()
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  await dialog.getByRole('button', { name: 'Удалить дело' }).click()
  await expect
    .poll(async () => (await call(api, '/api/timetable')).filter((e) => e.weekday === 3).length)
    .toBe(0)

  // today's items can be ticked off; the mark is kept for this date
  const zone = (await call(api, '/api/profile')).settings.timezone || 'UTC'
  const todayDate = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date())
  const todayWeekday =
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(
      new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short' }).format(new Date()),
    ) + 1
  const chore = unique('Зарядка')
  const [made] = await call(
    api,
    '/api/timetable',
    'POST',
    { weekdays: [todayWeekday], start_min: 5, end_min: 30, title: chore, kind: 'sport' },
    201,
  )
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/app/schedule')
  await page.getByRole('button', { name: 'Отметить сделанным: ' + chore }).click()
  await expect
    .poll(async () => (await call(api, '/api/timetable/done?day=' + todayDate)).entry_ids)
    .toContain(made.id)
  await expect(page.getByText(/Сегодня сделано/)).toBeVisible()
  await page.getByRole('button', { name: 'Снять отметку: ' + chore }).click()
  await expect
    .poll(async () => (await call(api, '/api/timetable/done?day=' + todayDate)).entry_ids)
    .not.toContain(made.id)
  // a class without a tick: no done button, and the API refuses a mark
  const lecture = unique('Лекция')
  const [noTick] = await call(
    api,
    '/api/timetable',
    'POST',
    {
      weekdays: [todayWeekday],
      start_min: 35,
      end_min: 60,
      title: lecture,
      kind: 'study',
      checkable: false,
    },
    201,
  )
  expect(noTick.checkable).toBe(false)
  await page.reload()
  await expect(page.getByRole('button', { name: new RegExp(lecture) }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Отметить сделанным: ' + lecture })).toHaveCount(0)
  const refused = await api.fetch(`/api/timetable/${noTick.id}/done`, {
    method: 'PUT',
    data: { day: todayDate, done: true },
  })
  expect(refused.status()).toBe(400)
  await call(api, '/api/timetable/' + noTick.id, 'PATCH', { checkable: true })
  await page.reload()
  await expect(page.getByRole('button', { name: 'Отметить сделанным: ' + lecture })).toBeVisible()

  // a mark for a date whose weekday does not match is refused
  const wrong = await api.fetch(`/api/timetable/${made.id}/done`, {
    method: 'PUT',
    data: { day: '2026-01-01', done: true },
  })
  expect(wrong.status()).toBe(400)

  // another account cannot see or change these classes
  const other = await client(playwright, 'b')
  expect((await call(other, '/api/timetable')).some((e) => e.title === title)).toBe(false)
  const mine = (await call(api, '/api/timetable')).find((e) => e.title === title)
  expect((await other.fetch('/api/timetable/' + mine.id, { method: 'DELETE' })).status()).toBe(404)
  expect(errors).toEqual([])
})

test('classes show whether they are a lecture or practice', async ({ page, playwright }) => {
  const api = await client(playwright)
  for (const e of await call(api, '/api/timetable'))
    await call(api, '/api/timetable/' + e.id, 'DELETE')
  const add = (start_min, title, note) =>
    call(
      api,
      '/api/timetable',
      'POST',
      {
        weekdays: [1, 2, 3, 4, 5, 6],
        start_min,
        end_min: start_min + 50,
        title,
        kind: 'study',
        room: 'A-101',
        note,
      },
      201,
    )
  await add(540, 'Computer Organisation and Architecture', 'Лекция · GR-1')
  await add(600, 'Computer Organisation and Architecture', 'Практика · GR-1')
  await add(660, 'Английский', '')
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/app/schedule')
  const cards = page.locator('.tt-card')
  await expect(cards.nth(0).locator('.tt-card-kind')).toContainText('Лекция')
  await expect(cards.nth(1).locator('.tt-card-kind')).toContainText('Практика')
  await expect(cards.nth(2).locator('.tt-card-kind')).toContainText('Учёба')
  if (SHOTS) await page.screenshot({ path: SHOTS + '/lesson-day.png', fullPage: true })

  await page.getByRole('button', { name: 'Неделя', exact: true }).click()
  await expect(
    page.getByRole('button', { name: /^Понедельник, 09:00–09:50, .*, A-101, Лекция/ }),
  ).toBeVisible()
  // the type fits inside its block, on a small laptop too
  for (const width of [1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    for (const label of await page.locator('.tt-block .tt-lesson').all()) {
      const [inner, outer] = await label.evaluate((el) =>
        [el, el.closest('.tt-block')].map((x) => {
          const box = x.getBoundingClientRect()
          return [box.right, box.bottom]
        }),
      )
      expect(inner[0]).toBeLessThanOrEqual(outer[0])
      expect(inner[1]).toBeLessThanOrEqual(outer[1])
    }
  }
  if (SHOTS) await page.screenshot({ path: SHOTS + '/lesson-week.png', fullPage: true })
  await page.getByRole('button', { name: 'День', exact: true }).click()

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(cards.nth(0).locator('.tt-card-kind')).toContainText('Лекция')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  if (SHOTS) await page.screenshot({ path: SHOTS + '/lesson-phone.png', fullPage: true })
})

test('accent colour: picked in profile, applied everywhere, persisted', async ({
  page,
  playwright,
}) => {
  const api = await client(playwright)
  await page.goto('/app/profile')
  await page.getByRole('radio', { name: 'Розовый' }).check()
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'pink')
  await expect.poll(async () => (await call(api, '/api/profile')).settings.accent).toBe('pink')
  if (SHOTS) {
    await page.waitForTimeout(600)
    await page.screenshot({ path: SHOTS + '/profile-pink.png' })
  }
  await page.goto('/app/tasks')
  const primary = page.getByRole('button', { name: 'Новая задача', exact: true })
  // light or dark pink, whichever theme an earlier test left on
  await expect(primary).toHaveCSS('background-color', /rgb\((214, 51, 108|255, 107, 157)\)/)
  if (SHOTS) {
    await call(api, '/api/profile', 'PATCH', { settings: { theme: 'dark' } })
    await page.goto('/app/schedule')
    await page.waitForTimeout(800)
    await page.screenshot({ path: SHOTS + '/schedule-dark-pink.png' })
    await call(api, '/api/profile', 'PATCH', { settings: { theme: 'light' } })
  }
  await call(api, '/api/profile', 'PATCH', { settings: { accent: 'blue' } })
})
