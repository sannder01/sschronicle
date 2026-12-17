import { test, expect } from '@playwright/test'
import { login } from './helpers'

test.beforeEach(async ({ context }) => login(context))
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

const SHOTS = process.env.SCHEDULE_SHOTS

test('phone: the round button opens the spaces by tap or by hold-and-slide, toasts by sonner', async ({
  page,
}) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/app/tasks')
  const bottom = page.getByRole('navigation', { name: 'Нижняя навигация' })
  const orbit = bottom.getByRole('button', { name: 'Разделы', exact: true })
  await expect(orbit).toHaveAttribute('aria-expanded', 'false')
  await expect(bottom.getByRole('link', { name: 'Заметки' })).toBeHidden()

  // a tap fans the favourites out, a tap on one goes there
  await orbit.click()
  await expect(orbit).toHaveAttribute('aria-expanded', 'true')
  await page.waitForTimeout(700)
  if (SHOTS) await page.screenshot({ path: SHOTS + '/fab-390.png' })
  await bottom.getByRole('link', { name: 'Заметки' }).click()
  await expect(page).toHaveURL(/\/app\/notes/)
  await expect(orbit).toHaveAttribute('aria-expanded', 'false')

  // "All" opens the bubble menu with every space
  await orbit.click()
  await page.waitForTimeout(500)
  await bottom.getByRole('button', { name: 'Все разделы' }).click()
  await page.getByRole('list', { name: 'Все разделы' }).getByRole('link', { name: 'Доска' }).click()
  await expect(page).toHaveURL(/\/app\/board/)

  // Escape closes it without moving
  await orbit.click()
  await page.keyboard.press('Escape')
  await expect(orbit).toHaveAttribute('aria-expanded', 'false')

  // hold, slide to Tasks and let go
  const start = await orbit.boundingBox()
  const tasks = page.locator('.site-fab-item[data-key="tasks"]')
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await expect(orbit).toHaveAttribute('aria-expanded', 'true')
  await page.waitForTimeout(600)
  const target = await tasks.boundingBox()
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 })
  await expect(tasks).toHaveClass(/hot/)
  await page.mouse.up()
  await expect(page).toHaveURL(/\/app\/tasks/)

  // a toast from sonner after saving the profile name
  await page.goto('/app/profile')
  await page.getByLabel('Имя', { exact: true }).fill('Александр М.')
  await page.getByRole('button', { name: 'Сохранить имя' }).click()
  await expect(page.locator('[data-sonner-toast]').getByText('Изменения сохранены')).toBeVisible()
  if (SHOTS) await page.screenshot({ path: SHOTS + '/toast-390.png' })
  await page.getByLabel('Имя', { exact: true }).fill('Александр')
  await page.getByRole('button', { name: 'Сохранить имя' }).click()
  expect(errors).toEqual([])
})
