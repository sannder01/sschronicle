import { test, expect } from '@playwright/test'
import { login, unique, baseURL } from './helpers'

test.beforeEach(async ({ context }) => login(context))

test('lab: write an experiment, publish it, read it signed out, unpublish it', async ({
  page,
  browser,
}) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const title = unique('Кэш на клиенте ускорил ленту')

  // a new draft opens straight in the editor
  await page.goto('/app/lab')
  await expect(page.getByRole('heading', { name: 'Эксперименты', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Новый эксперимент' }).first().click()
  await expect(page).toHaveURL(/\/app\/lab\/\d+\/edit$/)

  await page.getByLabel('Название эксперимента').fill(title)
  await page.getByLabel('Лид').fill('Проверял, станет ли лента быстрее с кэшем.')
  await page.getByLabel('Новый тег').fill('Performance')
  await page.getByLabel('Новый тег').press('Enter')
  await expect(page.locator('.lab-tag-input').getByText('#performance')).toBeVisible()
  await page.getByRole('radio', { name: 'Сработало', exact: true }).click()
  const body = page.locator('.lab-editor-content .ProseMirror')
  await body.click()
  await page.keyboard.type('Гипотеза: повторные заходы станут мгновенными.')
  // a code block turns the current paragraph into code, so start a new one first
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Блок кода' }).click()
  await page.keyboard.type('const cache = new Map()')
  await expect(page.locator('.lab-save-state')).toHaveText('Сохранено', { timeout: 10000 })

  // publishing explains what becomes public first
  await page.getByRole('button', { name: 'Опубликовать' }).click()
  const dialog = page.getByRole('dialog', { name: 'Опубликовать эксперимент?' })
  await expect(dialog.getByText('название, лид, итог и теги')).toBeVisible()
  await dialog.getByRole('button', { name: 'Опубликовать' }).click()
  await expect(page.locator('[data-sonner-toast]').getByText('Опубликовано')).toBeVisible()
  const href = await page.getByRole('link', { name: 'Открыть' }).getAttribute('href')
  expect(href).toMatch(/^\/lab\/[a-z0-9-]+-[a-z0-9]{6}$/)

  // anyone can read it, without signing in
  const visitor = await browser.newContext()
  const reader = await visitor.newPage()
  await reader.goto(baseURL + href)
  await expect(reader.getByRole('heading', { name: title, level: 1 })).toBeVisible()
  await expect(reader.getByText('Сработало', { exact: true }).first()).toBeVisible()
  await expect(reader.locator('.lab-prose pre code')).toHaveText('const cache = new Map()')
  await reader.goto(baseURL + '/lab?tag=performance')
  await expect(reader.getByRole('link', { name: title })).toBeVisible()

  // back in the owner's view: unpublish, and the public page is gone
  await page.getByRole('link', { name: 'Готово' }).click()
  await expect(page).toHaveURL(/\/app\/lab\/\d+$/)
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Снять с публикации' }).click()
  await expect(page.getByText('Черновик — видите только вы')).toBeVisible()
  const gone = await reader.goto(baseURL + href)
  expect(gone.status()).toBe(404)
  await visitor.close()

  expect(errors).toEqual([])
})

test('landing: the sign-in page shows the spaces and the open lab', async ({ browser }) => {
  const visitor = await browser.newContext()
  // classic mode landing page
  await visitor.addCookies([
    { name: 'chronicle-version', value: 'classic', url: baseURL },
    { name: 'chronicle-style-2', value: 'soft', url: baseURL },
  ])
  const page = await visitor.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(baseURL + '/auth')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Chronicle')
  await expect(page.getByRole('button', { name: 'Продолжить с Google' }).first()).toBeVisible()
  // the Dock demo: tapping a space shows what it is for
  await page.getByRole('toolbar', { name: 'Dock' }).getByRole('button', { name: 'Дневник' }).click()
  await expect(page.locator('.landing-site h3')).toHaveText('Дневник')
  await page.getByRole('button', { name: 'Switch to English' }).click()
  await expect(page.getByRole('button', { name: 'Continue with Google' }).first()).toBeVisible()
  await visitor.close()
  expect(errors).toEqual([])
})
