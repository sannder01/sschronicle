import { test, expect } from '@playwright/test'
import { login, client, call, unique } from './helpers'

// Blair's account, so switching styles never changes how other specs see the app
test.beforeEach(async ({ context }) => login(context, 'b'))

test('interface styles switch from Profile and the terminal command line drives the app', async ({
  page,
  playwright,
}) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const api = await client(playwright, 'b')
  await call(api, '/api/profile', 'PATCH', { settings: { style: 'neon' } }, 400)
  await call(api, '/api/profile', 'PATCH', { settings: { style: 'soft', animations: true } })

  await page.goto('/app/profile')
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-style', 'soft')

  // plain: flat and static
  await page.locator('[data-style-card="plain"]').click()
  await expect(root).toHaveAttribute('data-style', 'plain')
  await expect(root).toHaveAttribute('data-motion', 'off')

  // vivid: the living background mounts
  await page.locator('[data-style-card="vivid"]').click()
  await expect(root).toHaveAttribute('data-style', 'vivid')
  await expect(page.locator('.vivid-paint canvas')).toHaveCount(1)

  // vivid has its own full-screen menu of every space: it opens, leads on and closes on Escape
  const all = page.locator('.site-header').getByRole('button', { name: 'Все разделы' })
  await all.click()
  await expect(all).toHaveAttribute('aria-expanded', 'true')
  const sheet = page.getByRole('list', { name: 'Все разделы' })
  await expect(sheet.getByRole('link', { name: 'Кабинет' })).toHaveAttribute('aria-current', 'page')
  await page.keyboard.press('Escape')
  await expect(page.locator('.vm-overlay')).toHaveCount(0)
  await expect(all).toBeFocused()

  // terminal: the choice survives a reload, painted before React loads
  await page.locator('[data-style-card="terminal"]').click()
  await expect(root).toHaveAttribute('data-style', 'terminal')
  await page.reload()
  await expect(root).toHaveAttribute('data-style', 'terminal')
  await expect(page.locator('.vivid-paint')).toHaveCount(0)

  const input = page.locator('#tty-input')
  await input.fill('cd tasks')
  await input.press('Enter')
  await expect(page).toHaveURL(/\/app\/tasks$/)
  const title = unique('Терминальная задача')
  await input.fill(`tasks add ${title}`)
  await input.press('Enter')
  await expect(page.locator('.tty-log')).toContainText(`+ ${title}`)
  await expect(page.locator('.main-content')).toContainText(title)

  await input.fill('nonsense')
  await input.press('Enter')
  await expect(page.locator('.tty-log')).toContainText('nonsense:')

  // exit leaves the terminal for the default classic style
  await input.fill('exit')
  await input.press('Enter')
  await expect(root).toHaveAttribute('data-style', 'soft')
  await expect(page.locator('.tty-bar')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('each device keeps its own style', async ({ page, browser, playwright }) => {
  const api = await client(playwright, 'b')
  await call(api, '/api/profile', 'PATCH', { settings: { style: 'soft', animations: true } })
  const pinned = (target) =>
    expect
      .poll(async () =>
        (await target.context().cookies()).some((c) => c.name === 'chronicle-style-2'),
      )
      .toBe(true)
  const laptop = await browser.newContext()
  await login(laptop, 'b')
  const other = await laptop.newPage()
  await other.goto('/app/profile')
  await expect(other.locator('html')).toHaveAttribute('data-style', 'soft')
  await pinned(other)

  await page.goto('/app/profile')
  await pinned(page)
  await page.locator('[data-style-card="plain"]').click()
  await expect(page.locator('html')).toHaveAttribute('data-style', 'plain')
  await expect.poll(async () => (await call(api, '/api/profile')).settings.style).toBe('plain')

  // the laptop stays soft
  await other.reload()
  await expect(other.locator('[data-style-card="soft"] input')).toBeChecked()
  await expect(other.locator('html')).toHaveAttribute('data-style', 'soft')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-style', 'plain')

  // a new device starts with the last choice
  const phone = await browser.newContext()
  await login(phone, 'b')
  const fresh = await phone.newPage()
  await fresh.goto('/app/profile')
  await expect(fresh.locator('html')).toHaveAttribute('data-style', 'plain')
  await laptop.close()
  await phone.close()
  await call(api, '/api/profile', 'PATCH', { settings: { style: 'soft' } })
  await api.dispose()
})

test('plain moves nothing and downloads no 3D, pictures of relics or motion library', async ({
  page,
  playwright,
}) => {
  const api = await client(playwright, 'b')
  await call(api, '/api/profile', 'PATCH', { settings: { style: 'plain', animations: true } })
  const heavy = []
  page.on('request', (request) => {
    if (
      /\/ranks\/|\.glb|model-viewer|BellToggle|BubbleMenu|BlurText|VividLayer/.test(request.url())
    )
      heavy.push(request.url())
  })
  await page.goto('/app/progress')
  await expect(page.locator('.relic-letter')).toBeVisible()
  await expect(page.locator('.relic-card')).toHaveCount(8)
  await expect(page.locator('.progress-page :is(img, canvas, model-viewer)')).toHaveCount(0)
  await page.goto('/app/profile')
  await expect(page.locator('[data-style-card="plain"] input')).toBeChecked()
  await page.goto('/app')
  await expect(page.locator('.hub:not([data-loading])')).toBeVisible()
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
  expect(heavy).toEqual([])
  await call(api, '/api/profile', 'PATCH', { settings: { style: 'soft' } })
  await api.dispose()
})

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('the terminal is PC only: a phone shows soft and the card is disabled', async ({
    page,
    playwright,
  }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const api = await client(playwright, 'b')
    await call(api, '/api/profile', 'PATCH', { settings: { style: 'terminal', animations: true } })

    await page.goto('/app/profile')
    await expect(page.locator('html')).toHaveAttribute('data-style', 'soft')
    await expect(page.locator('.tty-bar')).toHaveCount(0)
    const card = page.locator('[data-style-card="terminal"]')
    await expect(card.locator('input')).toBeDisabled()
    await expect(card).toContainText('Только на компьютере')
    // nothing pans the page sideways
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0)

    await call(api, '/api/profile', 'PATCH', { settings: { style: 'soft' } })
    expect(errors).toEqual([])
  })
})
