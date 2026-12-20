import { test, expect } from '@playwright/test'
import { login, client, call, unique } from './helpers'

// Blair's account: Alex's home screen is kept busy by the other specs' tasks
test.beforeEach(async ({ context }) => login(context, 'b'))

test('home: tick off a task and a habit right on their cards', async ({ page, playwright }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const api = await client(playwright, 'b'),
    title = unique('Купить хлеб'),
    name = unique('Зарядка')
  // long overdue and urgent, so it is first in the card's short list
  const task = await call(
    api,
    '/api/tasks',
    'POST',
    { title, priority: 'high', due_date: '2000-01-01' },
    201,
  )
  const habit = await call(api, '/api/habits', 'POST', { name, frequency: 'daily' }, 201)

  await page.goto('/app')
  const tasks = page.getByRole('list', { name: 'Ближайшие дела' })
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
