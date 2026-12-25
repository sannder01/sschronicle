import { test, expect } from '@playwright/test'
import { login, client, call, unique } from './helpers'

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
  await row.getByRole('button', { name: /Выполнить|Завершить/ }).click()
  await expect(row).toHaveCount(0)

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
