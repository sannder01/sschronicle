import { test, expect } from '@playwright/test'

test('the trial page works without sign-in, asks the server for nothing and stays out of search', async ({
  page,
}) => {
  const errors = [],
    asked = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) asked.push(request.url())
  })
  await page.goto('/matter-demo?level=0')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Свободно')
  await expect(page.locator('.matter-canvas')).toHaveAttribute('data-ready', /webgl|still/)
  // the scene never stands in the way of a click
  await page.getByRole('button', { name: 'Задачи', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Задачи')
  const first = page.getByRole('button', { name: 'Выполнить: Собрать макет стенда' })
  await first.click()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Таймер', exact: true }).click()
  await expect(page.getByRole('timer')).toHaveText(/^\d\d:\d\d$/)
  // one canvas for everything
  await expect(page.locator('canvas')).toHaveCount(1)
  expect(asked).toEqual([])
  expect(errors).toEqual([])
})
