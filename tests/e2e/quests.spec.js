import { test, expect } from '@playwright/test'
import { client, call, login, unique } from './helpers'

test('daily quests are tasks, any task trains its stat, rerolls and XP', async ({ playwright }) => {
  const alex = await client(playwright, 'a'),
    blair = await client(playwright, 'b')
  const before = (await call(alex, '/api/profile')).stats.xp
  const board = await call(alex, '/api/quests')
  expect(board.daily).toHaveLength(3)
  expect(new Set(board.daily.map((q) => q.stat)).size).toBe(3)
  expect(board.daily.map((q) => q.quest_slot)).toEqual([0, 1, 2])
  expect(board.daily.every((q) => q.due_date === board.today && !q.completed)).toBe(true)
  // the same day gives the same quests, and they are ordinary tasks
  const again = await call(alex, '/api/quests')
  expect(again.daily.map((q) => q.id)).toEqual(board.daily.map((q) => q.id))
  const tasks = await call(alex, '/api/tasks')
  const ids = board.daily.map((q) => q.id)
  expect(tasks.filter((task) => ids.includes(task.id))).toHaveLength(3)
  expect(
    tasks.filter((task) => task.quest_slot != null && task.quest_day === board.today),
  ).toHaveLength(3)

  const [first, second, third] = board.daily
  const swapped = await call(alex, `/api/quests/${second.id}/reroll`, 'POST')
  expect(swapped.id).toBe(second.id)
  expect(swapped.quest_template).not.toBe(second.quest_template)
  await call(alex, `/api/quests/${third.id}/reroll`, 'POST', undefined, 409)
  await call(blair, `/api/quests/${first.id}/reroll`, 'POST', undefined, 404)
  await call(blair, `/api/tasks/${first.id}`, 'PATCH', { completed: true }, 404)

  const xp = { low: 10, medium: 25, high: 50 }
  for (const quest of [first, swapped, third])
    await call(alex, `/api/tasks/${quest.id}`, 'PATCH', { completed: true })
  // a second click does not add XP twice
  await call(alex, `/api/tasks/${first.id}`, 'PATCH', { completed: true })
  await call(alex, `/api/quests/${first.id}/reroll`, 'POST', undefined, 409)
  const xpFromDaily = xp[first.priority] + xp[swapped.priority] + xp[third.priority] + 25
  expect((await call(alex, '/api/profile')).stats.xp).toBe(before + xpFromDaily)

  // an own task picks its stat in Tasks and counts the same way
  const title = unique('Прочитать 30 страниц')
  await call(alex, '/api/tasks', 'POST', { title, stat: 'luck' }, 400)
  const own = await call(
    alex,
    '/api/tasks',
    'POST',
    { title, stat: 'outlook', priority: 'high' },
    201,
  )
  expect(own.stat).toBe('outlook')
  const plain = await call(alex, '/api/tasks', 'POST', { title: unique('Без характеристики') }, 201)
  expect(plain.stat).toBe(null)
  await call(alex, `/api/tasks/${own.id}`, 'PATCH', { completed: true })
  await call(alex, `/api/tasks/${plain.id}`, 'PATCH', { completed: true })
  const after = await call(alex, '/api/quests')
  expect(after.totals.combos).toBeGreaterThanOrEqual(1)
  expect(after.stats.outlook.xp).toBeGreaterThanOrEqual(50)
  expect(after.stats.discipline.xp).toBeGreaterThanOrEqual(25 + 25)
  const today = after.activity.find((d) => d.day === after.today)
  expect(today.kinds.quests).toBeGreaterThanOrEqual(xpFromDaily - 25)
  expect(today.kinds.tasks).toBeGreaterThanOrEqual(50 + 25)
  expect(today.kinds.combo).toBe(25)
  expect(after.history.some((q) => q.id === own.id)).toBe(true)
  expect(after.tasks.some((q) => q.id === own.id)).toBe(true)
  expect(after.streak).toBeGreaterThanOrEqual(1)
  expect((await call(blair, '/api/quests')).tasks.some((q) => q.id === own.id)).toBe(false)

  // changing the stat later moves the XP
  await call(alex, `/api/tasks/${plain.id}`, 'PATCH', { stat: 'body' })
  expect((await call(alex, '/api/quests')).stats.body.xp).toBeGreaterThanOrEqual(25)
  await call(alex, `/api/tasks/${own.id}`, 'DELETE')
  await call(alex, `/api/tasks/${plain.id}`, 'DELETE')
  // deleting a daily quest does not deal a new one the same day
  await call(alex, `/api/tasks/${third.id}`, 'DELETE')
  expect((await call(alex, '/api/quests')).daily).toHaveLength(2)
  await alex.dispose()
  await blair.dispose()
})

test('daily quests have their own group in Tasks and can be switched off', async ({
  page,
  context,
  playwright,
}) => {
  const blair = await client(playwright, 'b')
  await call(blair, '/api/profile', 'PATCH', { settings: { daily_quests: 'no' } }, 400)
  const own = await call(blair, '/api/tasks', 'POST', { title: unique('Своя задача') }, 201)
  const { daily } = await call(blair, '/api/quests')
  await call(blair, `/api/tasks/${daily[0].id}`, 'PATCH', { completed: true })
  await login(context, 'b')
  await page.goto('/app/tasks')
  const group = page.getByRole('region', { name: 'Задания дня' })
  await expect(group.locator('.task-row')).toHaveCount(2)
  await expect(page.locator('.task-row', { hasText: own.title })).toBeVisible()
  await expect(group.locator('.task-row', { hasText: own.title })).toHaveCount(0)

  await group.getByRole('button', { name: 'Отключить' }).click()
  await expect(group).toHaveCount(0)
  await expect(page.locator('.task-row', { hasText: own.title })).toBeVisible()
  // off everywhere: nothing is dealt again, the finished quest keeps its place and XP
  await call(blair, '/api/hub')
  const off = await call(blair, '/api/quests')
  expect(off.daily_enabled).toBe(false)
  expect(off.daily.map((q) => q.id)).toEqual([daily[0].id])
  await page.goto('/app/progress')
  await expect(page.getByText('Отключены: Chronicle не добавляет свои задания')).toBeVisible()

  await page.getByRole('button', { name: 'Включить' }).click()
  await expect(page.locator('.quest-list:not(.compact) .quest-check')).toHaveCount(3)
  const on = await call(blair, '/api/quests')
  expect(new Set(on.daily.map((q) => q.quest_template)).size).toBe(3)
  // the next test starts with three open quests
  await call(blair, `/api/tasks/${daily[0].id}`, 'PATCH', { completed: false })
  await call(blair, `/api/tasks/${own.id}`, 'DELETE')
  await blair.dispose()
})

test('the progress page shows quests, tasks, stats, days and relics', async ({ page, context }) => {
  await login(context, 'b')
  await page.goto('/app/progress')
  await expect(page.getByRole('heading', { name: 'Прокачка' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Задания дня' })).toBeVisible()
  const checks = page.locator('.quest-list:not(.compact) .quest-check')
  await expect(checks).toHaveCount(3)
  await checks.first().click()
  await expect(checks.first()).toHaveAttribute('aria-pressed', 'true')

  const title = unique('Сыграть в шахматы')
  await page.getByLabel('Название задачи').fill(title)
  await page.getByRole('radio', { name: /Интеллект/ }).click()
  await page.getByRole('button', { name: 'Добавить' }).click()
  const card = page.locator('.quest-list.compact .quest-card', { hasText: title })
  await expect(card).toBeVisible()
  await expect(card.getByRole('combobox')).toContainText('Интеллект')

  // the same task and the daily quests are in Tasks
  await page.goto('/app/tasks')
  const row = page.locator('.task-row', { hasText: title })
  await expect(row).toBeVisible()
  await expect(row.locator('.task-stat')).toContainText('Интеллект')
  await expect(page.locator('.task-quest-badge').first()).toBeVisible()

  await page.goto('/app/progress')
  await expect(page.getByRole('grid', { name: 'Активность по дням' })).toBeVisible()
  await expect(page.locator('.stat-radar')).toBeVisible()
  await expect(page.locator('.relic-card')).toHaveCount(8)
  await page.locator('.relic-card').nth(3).click()
  await expect(page.getByText(/Предпросмотр/)).toBeVisible()
})
