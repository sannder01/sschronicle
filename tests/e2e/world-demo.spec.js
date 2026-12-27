import { test, expect } from '@playwright/test'

const DEMO_PLACES = [
  'tasks',
  'habits',
  'challenges',
  'schedule',
  'calendar',
  'notes',
  'diary',
  'learning',
  'board',
  'lab',
  'brain',
  'office',
  'progress',
  'focus',
  'profile',
  'portals',
]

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
  await expect(page.locator('main.frame[data-place="home"][data-state="here"]')).toBeVisible({
    timeout: 30000,
  })

  // Record exact canvas DOM node to prove one canvas survives across every SPA transition
  await page.evaluate(() => {
    window.__demoCanvas = document.querySelector('.world > canvas')
  })

  for (const key of DEMO_PLACES) {
    await page.locator('.hud-compass').click()
    const compass = page.locator('dialog.compass[open]')
    await expect(compass).toBeVisible()
    await compass.locator(`a[href="/world-demo/${key}"]`).click()
    await expect(page.locator(`main.frame[data-place="${key}"][data-state="here"]`)).toBeVisible({
      timeout: 30000,
    })
    const sameCanvas = await page.evaluate(
      () => document.querySelector('.world > canvas') === window.__demoCanvas,
    )
    expect(sameCanvas, `single persistent canvas after entering ${key}`).toBe(true)
  }

  // Also verify direct URL deep-link works offline
  await page.goto('/world-demo/diary')
  await expect(page.locator('.world')).toHaveAttribute('data-state', /lit|blind/, { timeout: 30000 })
  await expect(page.locator('main.frame[data-place="diary"][data-state="here"]')).toBeVisible({
    timeout: 30000,
  })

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
