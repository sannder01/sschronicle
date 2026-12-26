import { test, expect } from '@playwright/test'

test('world-demo works offline with no /api/ requests, single canvas, and navigates across places', async ({
  page,
}) => {
  const errors = []
  const asked = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => {
    const u = new URL(request.url())
    if (u.pathname.startsWith('/api/')) asked.push(u.pathname)
  })

  await page.goto('/world-demo')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  await expect(page.locator('.world')).toHaveAttribute('data-state', /lit|blind/, { timeout: 30000 })
  await expect(page.locator('.world > canvas')).toHaveCount(1)

  // Visit key rooms directly to verify zero runtime/API errors across the world
  for (const route of [
    '/world-demo/tasks',
    '/world-demo/habits',
    '/world-demo/challenges',
    '/world-demo/schedule',
    '/world-demo/calendar',
    '/world-demo/notes',
    '/world-demo/diary',
    '/world-demo/learning',
    '/world-demo/board',
    '/world-demo/lab',
    '/world-demo/brain',
    '/world-demo/office',
    '/world-demo/progress',
    '/world-demo/focus',
    '/world-demo/profile',
    '/world-demo/portals',
  ]) {
    await page.goto(route)
    await expect(page.locator('.world')).toHaveAttribute('data-state', /lit|blind/, {
      timeout: 30000,
    })
  }

  expect(asked).toEqual([])
  expect(errors).toEqual([])
})

test('version switcher flips cleanly between world and classic cookies', async ({ context, page }) => {
  const res = await page.request.get('/api/version?to=classic&from=/auth', { maxRedirects: 0 })
  expect(res.status()).toBe(307)
  expect(res.headers()['set-cookie'] || '').toContain('chronicle-version=classic')

  const resBack = await page.request.get('/api/version?to=world&from=/app', { maxRedirects: 0 })
  expect(resBack.status()).toBe(307)
  expect(resBack.headers()['set-cookie'] || '').toContain('chronicle-version=world')
  await context.clearCookies()
})
