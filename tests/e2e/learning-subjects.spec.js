import { test, expect } from '@playwright/test'
import { login, client, call, unique } from './helpers'

test.beforeEach(async ({ context }) => login(context))

test('subject states API: validation, update, privacy, delete', async ({ playwright }) => {
  const api = await client(playwright)
  const other = await client(playwright, 'b')
  const name = unique('Calculus')
  const s = await call(api, '/api/learning/subjects', 'POST', { title: '  ' + name + ' ' }, 201)
  expect(s).toMatchObject({ title: name, state: 'ok', note: '' })

  await call(api, '/api/learning/subjects', 'POST', { title: '' }, 400)
  await call(api, '/api/learning/subjects', 'POST', { title: 'x', state: 'great' }, 400)
  await call(api, '/api/learning/subjects', 'POST', { title: 'x'.repeat(121) }, 400)
  await call(api, `/api/learning/subjects/${s.id}`, 'PATCH', { note: 'n'.repeat(301) }, 400)
  await call(api, `/api/learning/subjects/${s.id}`, 'PATCH', {}, 400)

  const upd = await call(api, `/api/learning/subjects/${s.id}`, 'PATCH', {
    state: 'bad',
    note: 'завалил квиз',
  })
  expect(upd).toMatchObject({ id: s.id, title: name, state: 'bad', note: 'завалил квиз' })

  // another user neither sees nor changes it
  expect((await call(other, '/api/learning/subjects')).some((x) => x.id === s.id)).toBe(false)
  await call(other, `/api/learning/subjects/${s.id}`, 'PATCH', { state: 'ok' }, 404)
  await call(other, `/api/learning/subjects/${s.id}`, 'DELETE', undefined, 404)

  await call(api, `/api/learning/subjects/${s.id}`, 'DELETE')
  expect((await call(api, '/api/learning/subjects')).some((x) => x.id === s.id)).toBe(false)
})

test('subject states UI: add, mark, note, reload, delete with undo', async ({ page }) => {
  const name = unique('Физика')
  await page.goto('/app/learning')
  const panel = page.getByRole('region', { name: 'Как дела по предметам' })
  await expect(panel).toBeVisible()

  await panel.getByRole('textbox', { name: 'Новый предмет' }).fill(name)
  await panel.getByRole('textbox', { name: 'Новый предмет' }).press('Enter')
  const row = panel.locator('.ls-row', { has: page.locator(`input[value="${name}"]`) })
  await expect(row).toHaveCount(1)
  await expect(row.getByRole('radio', { name: 'Норм', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  )

  await row.getByRole('radio', { name: 'Подтянуть', exact: true }).click()
  await expect(row.getByRole('radio', { name: 'Подтянуть', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  const note = row.getByRole('textbox', { name: 'Заметка: ' + name })
  await note.fill('повторить интегралы')
  await note.press('Enter')
  await expect(page.getByText('Не удалось сохранить')).toHaveCount(0)

  await page.reload()
  await expect(row.getByRole('radio', { name: 'Подтянуть', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(row.getByRole('textbox', { name: 'Заметка: ' + name })).toHaveValue(
    'повторить интегралы',
  )

  // delete, undo, then delete for real
  await row.hover()
  await row.getByRole('button', { name: 'Удалить ' + name }).click()
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: 'Вернуть', exact: true }).click()
  await expect(row).toHaveCount(1)
  await row.hover()
  await row.getByRole('button', { name: 'Удалить ' + name }).click()
  await expect(row).toHaveCount(0)
  await page.waitForTimeout(5600)
  await page.reload()
  await expect(panel).toBeVisible()
  await expect(row).toHaveCount(0)
})
