import { test, expect } from '@playwright/test'
import { call, client, login, unique } from './helpers.js'
import { addDays, todayInZone } from '../../lib/dates.js'

// other specs share these accounts, so every test takes its tasks away again
let known = {}
test.beforeEach(async ({ context, playwright }) => {
  await login(context)
  for (const owner of ['a', 'b']) {
    const tasks = await call(await client(playwright, owner), '/api/tasks')
    known[owner] = new Set(tasks.map((task) => task.id))
  }
})
test.afterEach(async ({ playwright }) => {
  for (const owner of ['a', 'b']) {
    const api = await client(playwright, owner)
    for (const task of await call(api, '/api/tasks'))
      if (!known[owner].has(task.id) && task.quest_slot == null)
        await call(api, `/api/tasks/${task.id}`, 'DELETE')
  }
})
const zoneToday = async (api) =>
  todayInZone((await call(api, '/api/profile')).settings?.timezone || 'Asia/Qyzylorda')

test('quick add reads the date, time and repeat, and a chip can be turned off', async ({
  page,
  playwright,
}) => {
  const api = await client(playwright)
  const name = unique('Отчёт')
  const today = await zoneToday(api)
  await page.goto('/app/tasks')
  const field = page.getByRole('textbox', { name: 'Быстрая задача' })
  await field.fill(`${name} завтра 18:00`)
  const chips = page.locator('.quick-add-chips')
  await expect(chips.getByRole('button')).toHaveCount(2)
  await expect(chips).toContainText('Завтра')
  await field.press('Enter')
  await expect(field).toHaveValue('')
  await expect(page.getByText(name, { exact: true })).toBeVisible()
  const saved = (await call(api, '/api/tasks')).find((task) => task.title === name)
  expect(saved.due_date.slice(0, 10)).toBe(addDays(today, 1))
  expect(saved.due_time.slice(0, 5)).toBe('18:00')

  // without the chip the word stays in the title and there is no date
  const second = unique('Фильм')
  await field.fill(`${second} завтра`)
  await chips.getByRole('button', { name: /Завтра/ }).click()
  await field.press('Enter')
  await expect(page.getByText(`${second} завтра`, { exact: true })).toBeVisible()
  const kept = (await call(api, '/api/tasks')).find((task) => task.title === `${second} завтра`)
  expect(kept.due_date).toBeNull()
})

test('a repeating task gets its next copy when done and loses it when reopened', async ({
  playwright,
}) => {
  const api = await client(playwright)
  const title = unique('Полить цветы')
  const today = await zoneToday(api)
  expect((await api.post('/api/tasks', { data: { title, repeat: 'weekly' } })).status()).toBe(400)
  const task = await call(
    api,
    '/api/tasks',
    'POST',
    { title, due_date: today, repeat: 'weekly', subtasks: [{ title: 'Набрать воды' }] },
    201,
  )
  const copies = async () => (await call(api, '/api/tasks')).filter((x) => x.title === title)
  const step = task.subtasks[0]
  const ticked = await call(api, `/api/tasks/${task.id}`, 'PATCH', {
    subtask: { id: step.id, done: true },
  })
  expect(ticked.subtasks[0].done).toBe(true)

  await call(api, `/api/tasks/${task.id}`, 'PATCH', { completed: true })
  await call(api, `/api/tasks/${task.id}`, 'PATCH', { completed: true })
  let list = await copies()
  expect(list).toHaveLength(2)
  const next = list.find((x) => x.id !== task.id)
  expect(next.due_date.slice(0, 10)).toBe(addDays(today, 7))
  expect(next.subtasks[0].done).toBe(false)

  await call(api, `/api/tasks/${task.id}`, 'PATCH', { completed: false })
  list = await copies()
  expect(list.map((x) => x.id)).toEqual([task.id])
})

test('steps of a task are ticked from its row', async ({ page, playwright }) => {
  const api = await client(playwright)
  const title = unique('Курсовая')
  await call(
    api,
    '/api/tasks',
    'POST',
    { title, subtasks: [{ title: 'План' }, { title: 'Черновик' }] },
    201,
  )
  await page.goto('/app/tasks')
  await page.locator('.task-item').filter({ hasText: title }).locator('.task-steps').click()
  await page
    .getByRole('list', { name: `Подзадачи: ${title}` })
    .getByText('План')
    .click()
  await expect(
    page.locator('.task-item').filter({ hasText: title }).locator('.task-steps'),
  ).toContainText('1/2')
})

test('home counts today like Tasks does and says how many cards to review', async ({
  page,
  playwright,
}) => {
  const api = await client(playwright)
  const today = await zoneToday(api)
  await call(api, '/api/tasks', 'POST', { title: unique('На сегодня'), due_date: today }, 201)
  const exam = await call(
    api,
    '/api/learning/exams',
    'POST',
    { title: unique('Physics'), exam_date: addDays(today, 10) },
    201,
  )
  await call(
    api,
    `/api/learning/exams/${exam.id}/cards`,
    'POST',
    { cards: [{ question: 'F = ?', answer: 'ma' }] },
    201,
  )
  const { tasks } = await call(api, '/api/hub')
  await page.goto('/app')
  await expect(page.locator('.hub-widget[data-site="tasks"] .hub-number')).toHaveText(
    String(tasks.today_open),
  )
  await expect(page.locator('.hub-widget[data-site="learning"]')).toContainText('Повторить')
  await page.goto('/app/tasks')
  await expect(
    page.getByRole('button', { name: `Сегодня ${tasks.today_open}`, exact: true }),
  ).toBeVisible()
  await call(api, `/api/learning/exams/${exam.id}`, 'DELETE')
})

test('focus sessions are counted once and four of them finish the daily quest', async ({
  playwright,
}) => {
  const api = await client(playwright)
  const before = await call(api, '/api/focus')
  const start = (minutesAgo) => new Date(Date.now() - minutesAgo * 60000).toISOString()
  const first = { minutes: 25, started_at: start(30) }
  await call(api, '/api/focus', 'POST', first, 201)
  const again = await call(api, '/api/focus', 'POST', first, 201)
  expect(again.sessions).toBe(before.sessions + 1)
  for (const minutesAgo of [60, 90, 120])
    await call(api, '/api/focus', 'POST', { minutes: 25, started_at: start(minutesAgo) }, 201)
  // a session that could not have happened yet
  expect(
    (await api.post('/api/focus', { data: { minutes: 50, started_at: start(1) } })).status(),
  ).toBe(400)
  const quest = (await call(api, '/api/quests')).daily.find((q) => q.quest_template === 'deep-work')
  if (quest) expect(quest.completed).toBe(true)
})

test('the focus timer starts from a task and survives a reload', async ({ page, playwright }) => {
  const api = await client(playwright)
  const title = unique('Глава')
  await call(api, '/api/tasks', 'POST', { title }, 201)
  await page.goto('/app/tasks')
  await page.getByRole('button', { name: `Действия: ${title}`, exact: true }).click()
  await page.getByRole('menuitem', { name: 'Фокус 25 минут' }).click()
  await expect(page.getByRole('button', { name: /^Фокус: 2[45]:\d\d$/ })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: /^Фокус: 2[45]:\d\d$/ }).click()
  await expect(page.getByRole('dialog')).toContainText(title)
  await page.getByRole('dialog').getByRole('button', { name: 'Сбросить' }).click()
  await expect(page.getByRole('button', { name: 'Таймер фокуса' })).toBeVisible()
})

test('the header timer: length, pause, five more minutes and Escape', async ({ page }) => {
  await page.goto('/app')
  const toggle = page.getByRole('button', { name: 'Таймер фокуса' })
  await toggle.click()
  const panel = page.getByRole('dialog', { name: 'Фокус' })
  const ruler = panel.getByRole('slider', { name: 'Сколько минут' })
  await ruler.press('PageUp')
  await expect(panel.getByRole('timer')).toContainText('30:00')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/idle.png` })
  // pulled to the left, the scale winds the timer up
  const box = await ruler.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + 20)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 90, box.y + 20, { steps: 8 })
  await page.mouse.up()
  await expect
    .poll(async () => Number(await ruler.getAttribute('aria-valuenow')))
    .toBeGreaterThan(33)
  await panel.getByRole('radio', { name: '25' }).click()
  await expect(ruler).toHaveAttribute('aria-valuenow', '25')
  await ruler.press('PageUp')
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(toggle).toBeFocused()

  await page.getByRole('button', { name: 'Начать: таймер' }).click()
  await page.getByRole('button', { name: /^Фокус: (30:00|29:\d\d)$/ }).click()
  await page.getByRole('button', { name: 'Пауза: таймер' }).click()
  await panel.getByRole('button', { name: '+5 мин' }).click()
  await expect(panel.getByRole('timer')).toContainText(/3[45]:\d\d/)
  if (process.env.SHOTS) {
    await page.screenshot({ path: `${process.env.SHOTS}/run.png` })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: `${process.env.SHOTS}/phone.png` })
    await page.setViewportSize({ width: 820, height: 900 })
    await page.screenshot({ path: `${process.env.SHOTS}/tablet.png` })
  }
  await panel.getByRole('button', { name: 'Продолжить' }).click()
  await panel.getByRole('button', { name: 'Сбросить' }).click()
  await expect(toggle).toBeVisible()
})

test('a task is dragged to another day in the calendar', async ({ page, playwright }) => {
  const api = await client(playwright, 'b')
  await login(page.context(), 'b')
  const title = unique('Перенос')
  const today = await zoneToday(api)
  // the month grid always has a full week after or before today
  const target = addDays(today, today.slice(8) > '20' ? -7 : 7)
  await call(api, '/api/tasks', 'POST', { title, due_date: today, priority: 'high' }, 201)
  await page.goto('/app/calendar')
  const chip = page.locator('.calendar-chip').filter({ hasText: title })
  const number = String(Number(target.slice(8)))
  const cell = page
    .locator('.calendar-day:not(.outside)')
    .filter({ has: page.getByText(number, { exact: true }) })
  await chip.dragTo(cell.first())
  await expect
    .poll(async () =>
      (await call(api, '/api/tasks')).find((x) => x.title === title).due_date.slice(0, 10),
    )
    .toBe(target)
})

test('exam: cards, a review pass and isolation between accounts', async ({ page, playwright }) => {
  const api = await client(playwright),
    other = await client(playwright, 'b')
  const title = unique('Calculus')
  const today = await zoneToday(api)
  await page.goto('/app/learning')
  await page.getByRole('button', { name: 'Добавить экзамен' }).click()
  await page.getByLabel('Предмет', { exact: true }).fill(title)
  await page.getByLabel('Дата экзамена', { exact: true }).fill(addDays(today, 10))
  await page.getByRole('dialog').getByRole('button', { name: 'Сохранить' }).click()
  await expect(page).toHaveURL(/\/app\/learning\/exams\/\d+$/)
  const id = Number(page.url().split('/').pop())
  for (const [question, answer] of [
    ['Что такое limit?', 'Значение, к которому стремится функция'],
    ['Производная sin x?', 'cos x'],
  ]) {
    await page.getByRole('textbox', { name: 'Вопрос' }).fill(question)
    await page.getByRole('textbox', { name: 'Ответ' }).fill(answer)
    await page.getByRole('button', { name: 'Добавить карточку' }).click()
    await expect(page.locator('.card-list').getByText(question)).toBeVisible()
  }
  await page.getByRole('button', { name: 'Начать повторение' }).click()
  await expect(page.getByText('Что такое limit?')).toBeVisible()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: /^Не помню/ }).click()
  await page.getByRole('button', { name: 'Показать ответ' }).click()
  await page.getByRole('button', { name: /^Помню/ }).click()
  // the forgotten card comes back in the same pass
  await expect(page.getByText('Что такое limit?')).toBeVisible()
  await page.getByRole('button', { name: 'Показать ответ' }).click()
  await page.getByRole('button', { name: /^Легко/ }).click()
  await expect(page.getByRole('heading', { name: 'На сегодня всё' })).toBeVisible()

  const exam = await call(api, `/api/learning/exams/${id}`)
  expect(exam.due).toBe(0)
  expect(exam.list.every((card) => card.due_on > today)).toBe(true)
  // the same question is not added twice
  expect(
    await call(
      api,
      `/api/learning/exams/${id}/cards`,
      'POST',
      { cards: [{ question: 'производная SIN x?', answer: 'cos x' }] },
      201,
    ),
  ).toEqual({ added: 0, skipped: 1 })
  expect((await other.get(`/api/learning/exams/${id}`)).status()).toBe(404)
  expect(
    (
      await other.post(`/api/learning/cards/${exam.list[0].id}/review`, { data: { grade: 'good' } })
    ).status(),
  ).toBe(404)
  await call(api, `/api/learning/exams/${id}`, 'DELETE')
})
