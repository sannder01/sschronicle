import { test, expect } from '@playwright/test'
import { login, client, call, unique } from './helpers'
import { addDays, todayInZone } from '../../lib/dates.js'

const SHOTS = process.env.SHOTS // optional folder for screenshots

test('one-off items: a film with history, today and the days ahead', async ({
  page,
  context,
  playwright,
}) => {
  await login(context)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const api = await client(playwright)
  // the test account starts with motion off; the film has to work while it glides
  await call(api, '/api/profile', 'PATCH', { settings: { animations: true } })
  const today = todayInZone((await call(api, '/api/profile')).settings?.timezone || 'UTC')
  const plan = (day, title, start = 600, more = {}) =>
    call(
      api,
      '/api/day-plans',
      'POST',
      { day, title, start_min: start, end_min: start + 60, ...more },
      201,
    )
  for (const item of (await call(api, '/api/day-plans?from=2000-01-01')).items)
    await call(api, '/api/day-plans/' + item.id, 'DELETE')
  const old = unique('Старое')
  await plan(addDays(today, -200), old)
  await plan(addDays(today, -1), 'Поход в кино', 1140, {
    color: 'indigo',
    done: true,
    room: 'Хан Шатыр',
  })
  await plan(addDays(today, 2), 'Съёмка клуба', 900, { color: 'teal', kind: 'work' })
  // stored out of order, given back in order
  await plan(addDays(today, 2), 'Завтрак с Аспаном', 600, { kind: 'food' })
  const list = await call(api, '/api/day-plans?from=' + addDays(today, -60))
  expect(list.items.map((item) => item.title)).toEqual([
    'Поход в кино',
    'Завтрак с Аспаном',
    'Съёмка клуба',
  ])
  expect(list.earlier).toBe(addDays(today, -200))

  await page.goto('/app/schedule')
  const film = page.getByRole('region', { name: 'Плёнка разовых дел' })
  const centre = film.locator('.film-cell[data-active]')
  await expect(centre).toContainText('Добавить на сегодня')
  await centre.getByRole('button').click()
  const dialog = page.getByRole('dialog')
  const title = unique('Парикмахер')
  await dialog.getByRole('textbox', { name: 'Что делаю' }).fill(title)
  await dialog.getByLabel('Начало').fill('00:00')
  await dialog.getByLabel('Конец').fill('23:55')
  await dialog.getByRole('textbox', { name: 'Место' }).fill('Мангилик Ел')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/film-editor.png` })
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(centre).toContainText(title)
  await expect(centre).toContainText('Сейчас')
  // it is not part of the weekly routine
  expect((await call(api, '/api/timetable')).some((entry) => entry.title === title)).toBe(false)

  await centre.getByRole('button', { name: 'Отметить сделанным: ' + title }).click()
  await expect(centre.getByRole('button', { name: 'Снять отметку: ' + title })).toBeVisible()
  await page.waitForTimeout(700)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/film.png` })

  // dragged to the right, the film winds back into the history and reads more of it
  const box = await film.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + 120)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 250, box.y + 120, { steps: 12 })
  await page.waitForTimeout(100)
  await page.mouse.move(box.x + box.width / 2 + 251, box.y + 120)
  await page.mouse.up()
  await expect(centre).toContainText('Поход в кино')
  await expect(film.getByText(old)).toBeAttached()
  await expect(centre).toContainText('Поход в кино')
  await page.getByRole('button', { name: 'К сегодня' }).click()
  await expect(centre).toContainText(title)

  // arrows move along the film; the centre frame opens and can be deleted
  await centre.locator('.film-open').press('ArrowRight')
  await expect(centre).toContainText('Завтрак с Аспаном')
  await page.keyboard.press('ArrowLeft')
  await expect(centre).toContainText(title)
  await page.keyboard.press('Enter')
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  await dialog.getByRole('button', { name: 'Удалить дело' }).click()
  await expect(centre).toContainText('Добавить на сегодня')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(700)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/film-phone.png` })
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${SHOTS}/film-dark.png` })
  }

  // another account sees and changes nothing
  const other = await client(playwright, 'b')
  expect((await call(other, '/api/day-plans?from=' + addDays(today, -300))).items).toEqual([])
  await call(other, '/api/day-plans/' + list.items[0].id, 'PATCH', { done: false }, 404)
  await call(
    api,
    '/api/day-plans',
    'POST',
    { day: 'завтра', title: 'x', start_min: 0, end_min: 5 },
    400,
  )
  expect(errors).toEqual([])
})
