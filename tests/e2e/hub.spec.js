import { test, expect } from '@playwright/test'
import { login, client, call, unique } from './helpers'

// Blair's account: Alex's home screen is kept busy by the other specs' tasks
test.beforeEach(async ({ context }) => login(context, 'b'))

test('home: tick off a task and a habit right on their cards', async ({ page, playwright }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const api = await client(playwright, 'b'),
    late = unique('Старый долг'),
    title = unique('Купить хлеб'),
    name = unique('Зарядка')
  // the card lists the newest tasks and leaves the late ones to the Tasks space
  const old = await call(api, '/api/tasks', 'POST', { title: late, due_date: '2000-01-01' }, 201)
  const task = await call(api, '/api/tasks', 'POST', { title, priority: 'high' }, 201)
  const habit = await call(api, '/api/habits', 'POST', { name, frequency: 'daily' }, 201)

  await page.goto('/app')
  const tasks = page.getByRole('list', { name: 'Недавние задачи' })
  await expect(tasks.getByRole('listitem').first()).toContainText(title)
  await expect(tasks).not.toContainText(late)
  await tasks.getByRole('button', { name: `Выполнить: ${title}` }).click()
  await expect
    .poll(async () => (await call(api, '/api/tasks')).find((x) => x.id === task.id)?.completed)
    .toBe(true)
  // the card still opens its space: the button did not navigate
  await expect(page).toHaveURL(/\/app$/)

  const mark = page.getByRole('list', { name: 'Привычки на сегодня' }).getByRole('button', { name })
  await mark.click()
  await expect(mark).toHaveAttribute('aria-pressed', 'true')
  await expect
    .poll(async () => (await call(api, '/api/habits')).find((x) => x.id === habit.id)?.done_today)
    .toBe(true)

  await page.locator('.hub-widget[data-site="habits"] .hub-widget-link').click()
  await expect(page).toHaveURL(/\/app\/habits$/)
  await call(api, `/api/habits/${habit.id}`, 'DELETE')
  await call(api, `/api/tasks/${old.id}`, 'DELETE')
  expect(errors).toEqual([])
})

test('quick search: Ctrl+K jumps to a space, and "+ text" makes a task', async ({
  page,
  playwright,
}) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const api = await client(playwright, 'b'),
    title = unique('Позвонить маме')
  await page.goto('/app')
  await expect(page.locator('.hub-grid')).toHaveAttribute('aria-busy', 'false')

  await page.keyboard.press('Control+KeyK')
  const box = page.getByRole('combobox', { name: 'Поиск' })
  await expect(box).toBeFocused()
  await box.fill('замет')
  await expect(page.getByRole('option').first()).toContainText('Заметки')
  await expect(page.getByRole('option').first()).toHaveAttribute('aria-selected', 'true')
  await box.press('Enter')
  await expect(page).toHaveURL(/\/app\/notes/)
  await expect(box).toHaveCount(0)

  await page.keyboard.press('Control+KeyK')
  await box.fill(`+ ${title}`)
  await expect(page.getByRole('option')).toHaveCount(1)
  await box.press('Enter')
  await expect(box).toHaveCount(0)
  await expect
    .poll(async () => (await call(api, '/api/tasks')).some((x) => x.title === title))
    .toBe(true)

  await page.keyboard.press('Control+KeyK')
  await page.keyboard.press('Escape')
  await expect(box).toHaveCount(0)
  expect(errors).toEqual([])
})

test('in vivid a tilted card lets go once a scroll slides it from under a still mouse', async ({
  page,
  playwright,
}) => {
  const api = await client(playwright, 'b')
  await call(api, '/api/profile', 'PATCH', { settings: { style: 'vivid', animations: true } })
  try {
    await page.goto('/app')
    const card = page.locator('.hub-widget[data-site="habits"] .hub-card')
    await expect(page.locator('.hub-phrase')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    // fonts and data still move the grid on a first visit: aim again until the card answers
    await expect(async () => {
      const box = await card.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + 40)
      await page.mouse.move(box.x + box.width / 2 + 12, box.y + 52, { steps: 3 })
      await expect(card).toHaveClass(/vv-hot/, { timeout: 600 })
    }).toPass()
    await page.mouse.wheel(0, 420)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200)
    await expect(card).not.toHaveClass(/vv-hot/)
    // and the card that slid under the mouse waits for it to move before it tilts
    await expect(page.locator('.vv-hot')).toHaveCount(0)
  } finally {
    await call(api, '/api/profile', 'PATCH', { settings: { style: 'soft' } })
  }
})
