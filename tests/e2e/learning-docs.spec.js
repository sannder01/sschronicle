import path from 'node:path'
import { test, expect } from '@playwright/test'
import { login, client, call, unique } from './helpers'

test.beforeEach(async ({ context }) => login(context))

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

test('learning docs API: versions, conflicts, sanitizing, moving, privacy', async ({
  playwright,
}) => {
  const api = await client(playwright)
  const other = await client(playwright, 'b')
  const map = await call(api, '/api/learning/maps', 'POST', { title: unique('Папка') }, 201)
  const doc = await call(
    api,
    '/api/learning/docs',
    'POST',
    { title: unique('Конспект'), map_id: map.id },
    201,
  )
  expect(doc.version).toBe(1)
  expect(doc.document.type).toBe('doc')

  // content change needs the version and bumps it; dangerous links are dropped
  const saved = await call(api, `/api/learning/docs/${doc.id}`, 'PATCH', {
    version: 1,
    document: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'опасно',
              marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
            },
            {
              type: 'text',
              text: ' красным',
              marks: [{ type: 'textStyle', attrs: { color: '#d92d20' } }],
            },
          ],
        },
        { type: 'image', attrs: { src: 'https://tracker.example/a.png' } },
      ],
    },
    stickers: [{ id: 'n1', kind: 'note', x: 0.5, y: 100, w: 200, color: 'pink', text: 'Привет' }],
  })
  expect(saved.version).toBe(2)
  const full = await call(api, `/api/learning/docs/${doc.id}`)
  expect(full.document.content).toHaveLength(1)
  expect(full.document.content[0].content[0].marks).toBeUndefined()
  expect(full.document.content[0].content[1].marks[0].attrs.color).toBe('#d92d20')
  expect(full.stickers[0].text).toBe('Привет')
  expect(full.breadcrumbs.map((b) => b.id)).toEqual([map.id])

  // a stale version is a conflict that carries the current document
  const stale = await api.fetch(`/api/learning/docs/${doc.id}`, {
    method: 'PATCH',
    data: { version: 1, title: 'старое' },
  })
  expect(stale.status()).toBe(409)
  expect((await stale.json()).current.version).toBe(2)

  // moving needs no version and does not bump it; search finds text
  const moved = await call(api, `/api/learning/docs/${doc.id}`, 'PATCH', { map_id: null })
  expect(moved.map_id).toBeNull()
  expect(moved.version).toBe(2)
  const found = await call(api, '/api/learning/docs?q=' + encodeURIComponent('красным'))
  expect(found.some((d) => d.id === doc.id)).toBe(true)
  const tree = await call(api, '/api/learning/tree')
  expect(tree.docs.find((d) => d.id === doc.id).map_id).toBeNull()

  // another account sees nothing
  expect((await other.fetch(`/api/learning/docs/${doc.id}`)).status()).toBe(404)
  expect((await other.fetch(`/api/learning/docs/${doc.id}`, { method: 'DELETE' })).status()).toBe(
    404,
  )
  const foreign = await other.fetch('/api/learning/docs', {
    method: 'POST',
    data: { map_id: map.id },
  })
  expect(foreign.status()).toBe(404)

  await call(api, `/api/learning/docs/${doc.id}`, 'DELETE')
  expect((await api.fetch(`/api/learning/docs/${doc.id}`)).status()).toBe(404)
})

test('learning docs UI: tree, Word-like editing, stickers, pictures, Word import, board', async ({
  page,
  playwright,
}) => {
  test.setTimeout(180000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const api = await client(playwright)
  const folder = unique('Матанализ')
  const map = await call(api, '/api/learning/maps', 'POST', { title: folder }, 201)
  const topicTitle = unique('Пределы')
  const lecture = unique('Лекция')
  const topic = await call(
    api,
    `/api/learning/maps/${map.id}/nodes`,
    'POST',
    { title: topicTitle },
    201,
  )
  // The dev server compiles a route on first visit and may reload the page while doing it:
  // open the editor once so later client-side navigation is not cut short.
  const warm = await call(api, '/api/learning/docs', 'POST', { title: 'warm-up' }, 201)
  await page.goto('/app/learning/doc/' + warm.id)
  await expect(page.locator('.doc-prose')).toBeVisible({ timeout: 60000 })
  await call(api, `/api/learning/docs/${warm.id}`, 'DELETE')

  // the folder is in the tree; a new document is created inside the open folder
  await page.goto('/app/learning/' + map.id)
  const tree = page.getByRole('complementary', { name: 'Папки и документы' })
  await expect(tree.getByRole('link', { name: folder })).toBeVisible()
  await tree.getByRole('button', { name: 'Новый документ' }).click()
  await expect(page).toHaveURL(/\/app\/learning\/doc\/\d+/)
  const docId = Number(page.url().match(/doc\/(\d+)/)[1])

  // title, text, formatting from the ribbon
  await page.getByRole('textbox', { name: 'Название документа' }).fill(lecture)
  await page.keyboard.press('Enter')
  await page.keyboard.type('Предел функции')
  await page.keyboard.press('Control+a')
  await page.getByRole('button', { name: 'Жирный (Ctrl+B)' }).click()
  await page.getByRole('button', { name: 'Цвет чернил' }).click()
  await page.getByRole('button', { name: 'Красные' }).click()
  await page.getByRole('button', { name: 'Маркер (выделение)' }).click()
  await page.getByRole('button', { name: 'Жёлтый' }).click()
  const prose = page.locator('.doc-prose')
  await expect(prose.locator('strong', { hasText: 'Предел функции' })).toBeVisible()
  await expect(prose.locator('mark', { hasText: 'Предел функции' })).toBeVisible()
  await expect(
    prose.locator('[style*="color"]', { hasText: 'Предел функции' }).first(),
  ).toBeVisible()

  // a picture and a sticker
  await page
    .locator('input[type=file][accept^="image/"]')
    .setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG })
  await expect(prose.locator('.doc-image img')).toHaveCount(1)
  await page.getByRole('button', { name: 'Стикер', exact: true }).click()
  const note = page.getByRole('textbox', { name: 'Текст стикера' })
  await note.fill('Не забыть!')
  await note.blur()
  await expect(page.getByRole('status')).toContainText('Сохранено', { timeout: 15000 })

  // everything survives a reload
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Название документа' })).toHaveValue(lecture)
  await expect(prose).toContainText('Предел функции')
  await expect(prose.locator('mark')).toHaveCount(1)
  await expect(prose.locator('.doc-image img')).toHaveCount(1)
  await expect(page.getByRole('textbox', { name: 'Текст стикера' })).toHaveValue('Не забыть!')
  const stored = await call(api, `/api/learning/docs/${docId}`)
  const marks = stored.document.content[0].content[0].marks.map((m) => m.type).sort()
  expect(marks).toEqual(['bold', 'highlight', 'textStyle'])
  expect(stored.map_id).toBe(map.id)

  // dark sheet: a viewing preference kept on the device
  const sheet = page.locator('.doc-sheet')
  const darkToggle = page.getByRole('button', { name: 'Тёмный лист' })
  await darkToggle.click()
  await expect(darkToggle).toHaveAttribute('aria-pressed', 'true')
  await expect(sheet).toHaveClass(/sheet-dark/)
  await expect(sheet).toHaveCSS('background-color', 'rgb(29, 32, 39)')
  // red ink under the yellow marker turns dark to stay readable
  await expect(prose.getByText('Предел функции')).toHaveCSS('color', 'rgb(29, 29, 31)')
  await page.reload()
  await expect(sheet).toHaveClass(/sheet-dark/)
  await page.screenshot({ path: test.info().outputPath('dark-sheet.png') })
  await darkToggle.click()
  await expect(sheet).not.toHaveClass(/sheet-dark/)

  // attach the document to a topic in its properties
  await page.getByRole('button', { name: 'Свойства документа' }).click()
  const dialog = page.getByRole('dialog', { name: 'Свойства документа' })
  await dialog.getByRole('combobox').nth(1).click()
  await page.getByRole('option', { name: new RegExp('^' + topicTitle) }).click()
  await dialog.getByRole('button', { name: 'Сохранить' }).click()
  await expect(page.locator('.doc-crumbs')).toContainText(topicTitle)
  expect((await call(api, `/api/learning/docs/${docId}`)).node_id).toBe(topic.id)

  // the document is listed in its folder in the tree
  await expect(tree.getByRole('link', { name: lecture })).toBeVisible()

  // import a Word file into the folder from the map page
  await page.goto('/app/learning/' + map.id)
  await expect(page.locator('.lm-doc-card', { hasText: lecture })).toBeVisible()
  const chooser = page.waitForEvent('filechooser')
  await page.locator('.lm-docs').getByRole('button', { name: 'Из Word' }).click()
  await (await chooser).setFiles(path.join(__dirname, 'fixtures', 'lecture.docx'))
  await expect(page).toHaveURL(/\/app\/learning\/doc\/\d+/, { timeout: 20000 })
  await expect(page.getByRole('textbox', { name: 'Название документа' })).toHaveValue('lecture')
  await expect(prose.locator('h1')).toHaveText('Пределы функций')
  await expect(prose.locator('h2')).toHaveText('Свойства')
  await expect(prose.locator('ul li')).toHaveCount(3)
  await expect(prose.locator('table td', { hasText: 'f(x)' })).toBeVisible()
  await expect(prose.locator('strong', { hasText: 'главное понятие' })).toBeVisible()
  await expect(prose.locator('u', { hasText: 'Важно запомнить' })).toBeVisible()
  await expect(prose.locator('.doc-image img')).toHaveCount(1)

  // the board shows learning: the folder, the topic and the documents
  await page.goto('/app/board')
  await page.getByRole('button', { name: 'Обучение', exact: true }).click()
  await expect(page.locator('.graph-node.folder', { hasText: folder })).toHaveCount(1)
  await expect(page.locator('.graph-node.topic', { hasText: topicTitle })).toHaveCount(1)
  await expect(page.locator('.graph-node.doc', { hasText: lecture })).toHaveCount(1)
  await page.getByRole('button', { name: 'Задачи', exact: true }).click()

  expect(errors).toEqual([])
})
