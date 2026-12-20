import { test, expect } from '@playwright/test'
import { client, call, login, unique } from './helpers'

test('daily quests, own quests, rerolls and XP', async ({ playwright }) => {
  const alex = await client(playwright, 'a'),
    blair = await client(playwright, 'b')
  const before = (await call(alex, '/api/profile')).stats.xp
  const board = await call(alex, '/api/quests')
  expect(board.daily).toHaveLength(3)
  expect(new Set(board.daily.map((q) => q.stat)).size).toBe(3)
  expect(board.daily.map((q) => q.slot)).toEqual([0, 1, 2])
  // the same day gives the same quests
  const again = await call(alex, '/api/quests')
  expect(again.daily.map((q) => q.id)).toEqual(board.daily.map((q) => q.id))

  const [first, second, third] = board.daily
  const swapped = await call(alex, `/api/quests/${second.id}/reroll`, 'POST')
  expect(swapped.id).toBe(second.id)
  expect(swapped.template).not.toBe(second.template)
  await call(alex, `/api/quests/${third.id}/reroll`, 'POST', undefined, 409)
  await call(blair, `/api/quests/${first.id}`, 'PATCH', { done: true }, 404)
  await call(alex, `/api/quests/${first.id}`, 'DELETE', undefined, 409)

  for (const quest of [first, swapped, third]) {
    const done = await call(alex, `/api/quests/${quest.id}`, 'PATCH', { done: true })
    expect(done.done).toBe(true)
  }
  // a second click does not add XP twice
  await call(alex, `/api/quests/${first.id}`, 'PATCH', { done: true })
  const xpFromDaily = first.xp + swapped.xp + third.xp + 25
  expect((await call(alex, '/api/profile')).stats.xp).toBe(before + xpFromDaily)

  const title = unique('Прочитать 30 страниц')
  await call(alex, '/api/quests', 'POST', { title, stat: 'luck' }, 400)
  const own = await call(
    alex,
    '/api/quests',
    'POST',
    { title, stat: 'outlook', difficulty: 'hard' },
    201,
  )
  expect(own.xp).toBe(50)
  await call(alex, `/api/quests/${own.id}`, 'PATCH', { done: true })
  const after = await call(alex, '/api/quests')
  expect(after.totals.combos).toBeGreaterThanOrEqual(1)
  expect(after.stats.outlook.xp).toBeGreaterThanOrEqual(50)
  const today = after.activity.find((d) => d.day === after.today)
  expect(today.kinds.quests).toBeGreaterThanOrEqual(xpFromDaily - 25 + 50)
  expect(today.kinds.combo).toBe(25)
  expect(after.history.some((q) => q.id === own.id)).toBe(true)
  expect(after.streak).toBeGreaterThanOrEqual(1)

  await call(blair, `/api/quests/${own.id}`, 'DELETE', undefined, 404)
  await call(alex, `/api/quests/${own.id}`, 'DELETE')
  expect((await call(blair, '/api/quests')).custom.some((q) => q.id === own.id)).toBe(false)
  await alex.dispose()
  await blair.dispose()
})

test('the progress page shows quests, stats, days and relics', async ({ page, context }) => {
  await login(context, 'b')
  await page.goto('/app/progress')
  await expect(page.getByRole('heading', { name: 'Прокачка' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Задания дня' })).toBeVisible()
  const checks = page.locator('.quest-list:not(.compact) .quest-check')
  await expect(checks).toHaveCount(3)
  await checks.first().click()
  await expect(checks.first()).toHaveAttribute('aria-pressed', 'true')

  const title = unique('Сыграть в шахматы')
  await page.getByLabel('Название задания').fill(title)
  await page.getByRole('radio', { name: /Интеллект/ }).click()
  await page.getByRole('button', { name: 'Добавить' }).click()
  await expect(page.locator('.quest-list.compact').getByText(title)).toBeVisible()

  await expect(page.getByRole('grid', { name: 'Активность по дням' })).toBeVisible()
  await expect(page.locator('.stat-radar')).toBeVisible()
  await expect(page.locator('.relic-card')).toHaveCount(8)
  await page.locator('.relic-card').nth(3).click()
  await expect(page.getByText(/Предпросмотр/)).toBeVisible()
})
