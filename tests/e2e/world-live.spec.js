import { test, expect } from '@playwright/test'
import { call, client, login, unique } from './helpers'

const ALL_WORLD_ROUTES = [
  '/app',
  '/app/tasks',
  '/app/habits',
  '/app/challenges',
  '/app/schedule',
  '/app/calendar',
  '/app/notes',
  '/app/diary',
  '/app/learning',
  '/app/board',
  '/app/lab',
  '/app/brain',
  '/app/office',
  '/app/progress',
  '/app/focus',
  '/app/profile',
  '/app/portals',
]

async function waitWorld(page) {
  await expect(page.locator('.world')).toHaveAttribute('data-state', /lit|blind/, { timeout: 30000 })
}

test.describe('authenticated New World against live PostgreSQL', () => {
  test('all 17 rooms load cleanly on real Postgres with zero API errors or runtime errors', async ({
    page,
    context,
  }) => {
    await login(context, 'c', 'world')
    const pageErrors = []
    const apiErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('response', (res) => {
      const path = new URL(res.url()).pathname
      if (path.startsWith('/api/') && res.status() >= 400) {
        apiErrors.push(`${res.status()} ${res.request().method()} ${path}`)
      }
    })

    for (const route of ALL_WORLD_ROUTES) {
      await page.goto(route)
      await waitWorld(page)
      await expect(page.locator('.world > canvas')).toHaveCount(1)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow, `${route} horizontal overflow`).toBeLessThanOrEqual(1)
    }

    expect(apiErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('Tasks guild hall: folder CRUD, quick pin, search, edit, seal complete, delete', async ({
    page,
    context,
  }) => {
    await login(context, 'c', 'world')
    const pageErrors = []
    const apiErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('response', (res) => {
      const path = new URL(res.url()).pathname
      if (path.startsWith('/api/') && res.status() >= 400) {
        apiErrors.push(`${res.status()} ${res.request().method()} ${path}`)
      }
    })

    const folderName = unique('Доска')
    const taskTitle = unique('Гильдейское дело')
    const editedTitle = `${taskTitle} правка`

    await page.goto('/app/tasks')
    await waitWorld(page)

    // Create folder
    await page.locator('.guild-folder-btn').click()
    const folderDialog = page.locator('dialog[open]')
    await expect(folderDialog).toBeVisible()
    await folderDialog.getByPlaceholder('Название новой папки').fill(folderName)
    await folderDialog.getByRole('button', { name: 'Создать' }).click()
    await expect(folderDialog.getByRole('button', { name: folderName })).toBeVisible()
    await folderDialog.getByRole('button', { name: folderName }).click()
    await expect(page.locator('.guild-folder-btn')).toContainText(folderName)

    // Create task via bell quick-pin (default due today with keyword 'сегодня')
    await page.getByRole('button', { name: /Новое задание/ }).click()
    const pinDialog = page.locator('dialog[open]')
    await pinDialog.getByPlaceholder('Что нужно сделать?').fill(`${taskTitle} сегодня !`)
    await pinDialog.getByRole('button', { name: 'Приколоть' }).click()
    await expect(page.locator('.notice-title', { hasText: taskTitle })).toBeVisible()

    // Search via guild ledger
    await page.getByRole('button', { name: /Журнал гильдии/ }).click()
    const ledger = page.locator('dialog[open]')
    await ledger.getByPlaceholder('Введите слово…').fill(taskTitle)
    await ledger.getByRole('button', { name: /Показать/ }).click()
    await expect(page.locator('.notice-title', { hasText: taskTitle })).toBeVisible()

    // Open and edit task
    await page.locator('.notice-open', { hasText: taskTitle }).click()
    const sheet = page.locator('dialog[open]')
    await sheet.getByLabel('Название').fill(editedTitle)
    await sheet.getByRole('button', { name: 'Сохранить' }).click()
    await expect(page.locator('.notice-title', { hasText: editedTitle })).toBeVisible()

    // Complete task with wax seal, check Done bay, then delete it
    await page.locator('.notice', { hasText: editedTitle }).locator('.notice-seal').click()
    await page.locator('.guild-sign', { hasText: 'Сделано' }).click()
    await expect(page.locator('.notice-title', { hasText: editedTitle })).toBeVisible()
    await page.locator('.notice-open', { hasText: editedTitle }).click()
    await page.locator('dialog[open]').getByRole('button', { name: 'Удалить' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Да, удалить' }).click()
    await expect(page.locator('.notice-title', { hasText: editedTitle })).toHaveCount(0)

    // Delete folder (exercises removeFolder(f))
    await page.locator('.guild-folder-btn').click()
    const fDialog = page.locator('dialog[open]')
    await fDialog
      .locator('.guild-folder-row', { hasText: folderName })
      .getByRole('button', { name: 'Удалить папку' })
      .click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Удалить' }).click()
    await expect(fDialog.locator('.guild-folder-row', { hasText: folderName })).toHaveCount(0)

    expect(apiErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('Habits, Challenges, Notes, Diary CRUD against live Postgres', async ({
    page,
    context,
  }) => {
    await login(context, 'c', 'world')
    const pageErrors = []
    const apiErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('response', (res) => {
      const path = new URL(res.url()).pathname
      if (path.startsWith('/api/') && res.status() >= 400) {
        apiErrors.push(`${res.status()} ${res.request().method()} ${path}`)
      }
    })

    // 1. Habits: plant, water, delete
    const habitName = unique('Росток')
    await page.goto('/app/habits')
    await waitWorld(page)
    await page.getByRole('button', { name: /Посадить привычку/ }).click()
    await page.locator('dialog[open]').getByLabel('Название').fill(habitName)
    await page.locator('dialog[open]').getByRole('button', { name: 'Посадить' }).click()
    const pot = page.locator('.pot', { hasText: habitName })
    await expect(pot).toBeVisible()
    await pot.locator('.pot-plant').click()
    await expect(pot).toHaveAttribute('data-done', 'true')
    await pot.locator('.pot-tag').click()
    await page.locator('dialog[open]').getByRole('button', { name: 'Удалить' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Удалить' }).click()
    await expect(pot).toHaveCount(0)

    // 2. Challenges: create, light torch, carve note, edit, restart, delete
    const chalName = unique('Лабиринт')
    const chalEdited = `${chalName} II`
    await page.goto('/app/challenges')
    await waitWorld(page)
    await page.getByRole('button', { name: 'Новый челлендж' }).click()
    await page.locator('dialog[open]').getByLabel('Название').fill(chalName)
    await page.locator('dialog[open]').getByRole('button', { name: 'Открыть вход' }).click()
    await expect(page).toHaveURL(/\/app\/challenges\/\d+/)
    await expect(page.locator('.floor-stone')).toContainText(chalName)
    await page.locator('.floor-actions').getByRole('button', { name: 'Зажечь факел' }).click()
    await expect(page.locator('.floor-actions').getByRole('button', { name: 'Пройден' })).toBeVisible()
    // Edit & restart & delete via chest
    await page.getByRole('button', { name: /Сундук попытки/ }).click()
    const chest = page.locator('dialog[open]')
    await chest.getByLabel('Название').fill(chalEdited)
    await chest.getByRole('button', { name: 'Сохранить' }).click()
    await expect(page.locator('.floor-stone')).toContainText(chalEdited)
    await page.getByRole('button', { name: /Сундук попытки/ }).click()
    await page.locator('dialog[open]').getByRole('button', { name: 'Заново' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Начать заново' }).click()
    await expect(page.locator('.floor-actions').getByRole('button', { name: 'Зажечь факел' })).toBeVisible()
    await page.locator('dialog[open]').getByRole('button', { name: 'Удалить' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Удалить' }).click()
    await expect(page).toHaveURL(/\/app\/challenges$/)

    // 3. Notes: create, edit title, pin, trash, burn permanently
    const noteTitle = unique('Свиток заметки')
    await page.goto('/app/notes')
    await waitWorld(page)
    await page.getByRole('button', { name: 'Новый лист' }).click()
    await expect(page).toHaveURL(/\/app\/notes\?note=\d+/)
    await page.locator('.note-title-input').fill(noteTitle)
    await expect(page.locator('.note-state')).toHaveText('Сохранено', { timeout: 10000 })
    await page.getByRole('button', { name: 'Закрепить' }).click()
    await expect(page.getByRole('button', { name: 'Закреплено' })).toBeVisible()
    await page.getByRole('button', { name: 'В корзину' }).click()
    await expect(page).toHaveURL(/\/app\/notes$/)
    await page.getByRole('button', { name: /Корзина \(жаровня\)/ }).click()
    await page.locator('.arc-card', { hasText: noteTitle }).click()
    await page.getByRole('button', { name: 'Сжечь' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Сжечь' }).click()
    await expect(page).toHaveURL(/\/app\/notes$/)

    // 4. Diary: open book, write entry, verify persisted across reload
    const diaryLine = unique('Запись у камина')
    await page.goto('/app/diary')
    await waitWorld(page)
    const openBook = page.getByRole('button', { name: /Открыть дневник|Дневник/ }).first()
    if (await openBook.isVisible()) await openBook.click()
    const editor = page.locator('.diary-page .ProseMirror, .spread .ProseMirror').first()
    await expect(editor).toBeVisible({ timeout: 20000 })
    await editor.click()
    await page.keyboard.type(diaryLine)
    await expect(page.locator('.diary-state, .spread')).toContainText(/сохранен/i, { timeout: 15000 })
    await page.reload()
    await waitWorld(page)
    const reopen = page.getByRole('button', { name: /Открыть дневник|Дневник/ }).first()
    if (await reopen.isVisible()) await reopen.click()
    await expect(page.locator('.diary-page .ProseMirror, .spread .ProseMirror').first()).toContainText(
      diaryLine,
      { timeout: 20000 },
    )

    expect(apiErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('Learning dome drag & CRUD, Board map drag & links, Lab publish, Brain & Office', async ({
    page,
    context,
    playwright,
  }) => {
    await login(context, 'c', 'world')
    const api = await client(playwright, 'c')
    const pageErrors = []
    const apiErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('response', (res) => {
      const path = new URL(res.url()).pathname
      if (path.startsWith('/api/') && res.status() >= 400) {
        apiErrors.push(`${res.status()} ${res.request().method()} ${path}`)
      }
    })

    // 1. Learning: create map, add topic star, drag star, edit description + note material, delete map
    const mapName = unique('Астрономия')
    const starName = unique('Полярная звезда')
    await page.goto('/app/learning')
    await waitWorld(page)
    await page.locator('.lib-book-add').click()
    await page.locator('dialog[open]').getByLabel('Название курса или темы').fill(mapName)
    await page.locator('dialog[open]').getByRole('button', { name: 'Создать том' }).click()
    await expect(page).toHaveURL(/\/app\/learning\?map=\d+/)

    await page.getByRole('button', { name: 'Новая звезда' }).click()
    await page.locator('dialog[open]').getByLabel('Название темы').fill(starName)
    await page.locator('dialog[open]').getByRole('button', { name: 'Добавить', exact: true }).click()
    const star = page.locator('.dome-star', { hasText: starName })
    await expect(star).toBeVisible()

    // Drag star and confirm PUT /positions succeeds without opening TopicSheet
    const sBox = await star.boundingBox()
    expect(sBox).not.toBeNull()
    const putPosPromise = page.waitForResponse(
      (r) => /\/api\/learning\/maps\/\d+\/positions$/.test(new URL(r.url()).pathname) && r.request().method() === 'PUT',
    )
    await page.mouse.move(sBox.x + sBox.width / 2, sBox.y + sBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(sBox.x + sBox.width / 2 + 80, sBox.y + sBox.height / 2 + 45, { steps: 6 })
    await page.mouse.up()
    const posRes = await putPosPromise
    expect(posRes.status()).toBe(200)
    await expect(page.locator('dialog[open]')).toHaveCount(0)

    // Open star, save description & add note material (verifies description + body/url:null)
    await page.waitForTimeout(260)
    await star.click()
    const topicDialog = page.locator('dialog[open]')
    await expect(topicDialog).toBeVisible()
    await topicDialog.getByLabel('Заметка по теме').fill('Ориентир на север')
    await topicDialog.getByPlaceholder('Название материала').fill('Конспект по небу')
    await topicDialog.getByRole('button', { name: 'Добавить' }).click()
    await expect(topicDialog).toContainText('Конспект по небу')
    await topicDialog.getByRole('button', { name: 'Сохранить' }).click()
    await expect(topicDialog).toHaveCount(0)

    // Delete map
    await page.getByRole('button', { name: 'Удалить карту' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Удалить' }).click()
    await expect(page).toHaveURL(/\/app\/learning$/)

    // 2. Board: drag task node (PUT /api/tasks/canvas) + draw & delete road
    const t1 = await call(api, '/api/tasks', 'POST', { title: unique('Поселение А') }, 201)
    const t2 = await call(api, '/api/tasks', 'POST', { title: unique('Поселение Б') }, 201)
    await page.goto('/app/board')
    await waitWorld(page)
    const townA = page.locator('.map-town', { hasText: t1.title })
    await expect(townA).toBeVisible()
    const tBox = await townA.boundingBox()
    expect(tBox).not.toBeNull()
    const canvasPut = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/tasks/canvas' && r.request().method() === 'PUT',
    )
    await page.mouse.move(tBox.x + tBox.width / 2, tBox.y + tBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(tBox.x + tBox.width / 2 + 90, tBox.y + tBox.height / 2 + 40, { steps: 6 })
    await page.mouse.up()
    expect((await canvasPut).status()).toBe(200)
    await expect(page.locator('dialog[open]')).toHaveCount(0)

    // Draw road between town A and town B
    await page.waitForTimeout(260)
    await townA.locator('.map-road-btn').click()
    await expect(page.locator('.map-road-hint')).toBeVisible()
    await page.locator('.map-town', { hasText: t2.title }).click()
    await expect(page.locator('.map-road-minor')).toHaveCount(1)
    await call(api, `/api/tasks/${t1.id}`, 'DELETE')
    await call(api, `/api/tasks/${t2.id}`, 'DELETE')

    // 3. Brain: crystal CRUD + AI team save (verifies version field)
    const crystalPath = `notes/world-test-${Date.now()}.md`
    await page.goto('/app/brain')
    await waitWorld(page)
    await page.getByRole('button', { name: 'Новый кристалл' }).click()
    const cDialog = page.locator('dialog[open]')
    await cDialog.getByLabel(/Путь файла/).fill(crystalPath)
    await cDialog.getByLabel(/Содержимое/).fill('# Тест\nЖивой кристалл.')
    await cDialog.getByRole('button', { name: 'Сохранить' }).click()
    await expect(page.locator('.crystal-btn', { hasText: crystalPath })).toBeVisible()
    await page.locator('.crystal-btn', { hasText: crystalPath }).click()
    await page.locator('dialog[open]').getByRole('button', { name: 'Удалить' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Удалить' }).click()
    await expect(page.locator('.crystal-btn', { hasText: crystalPath })).toHaveCount(0)

    await page.getByRole('button', { name: /Схема духов/ }).click()
    const teamPut = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/brain/team' && r.request().method() === 'PUT',
    )
    await page.locator('dialog[open]').getByRole('button', { name: 'Сохранить схему' }).click()
    expect((await teamPut).status()).toBe(200)

    // 4. Office: create & delete device key
    const devName = unique('Кузница')
    await page.goto('/app/office')
    await waitWorld(page)
    await page.getByRole('button', { name: /Устройства/ }).click()
    const oDialog = page.locator('dialog[open]')
    await oDialog.getByLabel('Новое устройство').fill(devName)
    await oDialog.getByRole('button', { name: 'Выковать ключ' }).click()
    await expect(oDialog.locator('.forge-key-box code')).toContainText('co_')
    await oDialog.locator('.forge-devices li', { hasText: devName }).getByRole('button', { name: 'Отключить' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Отключить' }).click()
    await expect(oDialog.locator('.forge-devices li', { hasText: devName })).toHaveCount(0)

    // 5. Lab: create, write, publish, verify /lab public page in world, delete
    const expTitle = unique('Алхимический опыт')
    await page.goto('/app/lab')
    await waitWorld(page)
    await page.getByRole('button', { name: /Новый опыт/ }).click()
    await expect(page).toHaveURL(/\/app\/lab\/\d+/)
    await page.locator('.lab-journal-title').fill(expTitle)
    const labEditor = page.locator('.lab-journal-body .ProseMirror')
    await labEditor.click()
    await page.keyboard.type('Проверяем публикацию опыта в открытую лабораторию.')
    await expect(page.locator('.lab-save-state')).toHaveText('Сохранено', { timeout: 10000 })
    await page.getByRole('button', { name: 'Опубликовать' }).click()
    await expect(page.getByRole('button', { name: 'Снять с публикации' })).toBeVisible()

    // Verify public /lab in anonymous New World context
    const guest = await page.context().browser().newContext()
    const gPage = await guest.newPage()
    await gPage.goto('/lab')
    await waitWorld(gPage)
    await expect(gPage.locator('.publab-card', { hasText: expTitle })).toBeVisible()
    await gPage.locator('.publab-card-title', { hasText: expTitle }).click()
    await waitWorld(gPage)
    await expect(gPage.locator('.publab-article h1')).toHaveText(expTitle)
    await guest.close()

    // Delete experiment through the journal UI (verifies 204 handling in world client)
    await page.getByRole('button', { name: 'Удалить опыт' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Удалить' }).click()
    await expect(page).toHaveURL(/\/app\/lab$/)

    // 6. Schedule: add weekly entry, verify visible, delete
    const schedTitle = unique('Пара магии')
    await page.goto('/app/schedule')
    await waitWorld(page)
    await page.getByRole('button', { name: 'Новое дело' }).click()
    const schedDialog = page.locator('dialog[open]')
    await schedDialog.getByLabel('Название').fill(schedTitle)
    await schedDialog.getByRole('button', { name: 'Добавить' }).click()
    await expect(page.locator('.shop-sign', { hasText: schedTitle })).toBeVisible()
    await page.locator('.shop-sign-open', { hasText: schedTitle }).click()
    await page.locator('dialog[open]').getByRole('button', { name: 'Удалить' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Удалить' }).click()
    await expect(page.locator('.shop-sign', { hasText: schedTitle })).toHaveCount(0)

    // 7. Calendar: add task on today's moon, move to another moon, delete
    const calTask = unique('Лунная задача')
    await page.goto('/app/calendar')
    await waitWorld(page)
    await page.getByRole('button', { name: 'Задача на день' }).click()
    await page.locator('dialog[open]').getByLabel('Название').fill(calTask)
    await page.locator('dialog[open]').getByRole('button', { name: 'Добавить', exact: true }).click()
    await expect(page.locator('.obs-day-list', { hasText: calTask })).toBeVisible()
    await page.locator('.obs-day-list li', { hasText: calTask }).getByRole('button', { name: /Перенести на другую луну/ }).click()
    await expect(page.locator('.obs-moving')).toBeVisible()
    await page.locator('.obs-moon:not([data-selected])').first().click()
    await expect(page.locator('.obs-day-list', { hasText: calTask })).toBeVisible()
    await page.locator('.obs-task-btn', { hasText: calTask }).click()
    await page.locator('dialog[open]').getByRole('button', { name: 'Удалить' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Да, удалить' }).click()
    await expect(page.locator('.obs-day-list', { hasText: calTask })).toHaveCount(0)

    // 8. Focus: light candle, pause, stop
    await page.goto('/app/focus')
    await waitWorld(page)
    await page.getByRole('button', { name: 'Зажечь свечу' }).click()
    await expect(page.getByRole('button', { name: 'Пауза' })).toBeVisible()
    await page.getByRole('button', { name: 'Пауза' }).click()
    await expect(page.getByRole('button', { name: 'Продолжить' })).toBeVisible()
    await page.getByRole('button', { name: 'Потушить' }).click()
    await expect(page.getByRole('button', { name: 'Зажечь свечу' })).toBeVisible()

    expect(apiErrors).toEqual([])
    expect(pageErrors).toEqual([])
    await api.dispose()
  })

  test('Profile version switching works both ways: world -> classic -> world, and /auth Gate loads', async ({
    page,
    context,
  }) => {
    await login(context, 'c', 'world')
    const pageErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.goto('/app/profile')
    await waitWorld(page)
    await page.getByRole('button', { name: /Открыть старую версию/ }).click()
    await expect(page.locator('.site-header')).toBeVisible({ timeout: 20000 })
    await expect(page.locator('.world')).toHaveCount(0)

    // Switch back to New World from classic header
    await page.locator('.site-header').getByRole('link', { name: /Новый мир|Вернуться в новый мир/ }).click()
    await waitWorld(page)
    await expect(page.locator('.world > canvas')).toHaveCount(1)

    // Verify unauthenticated Gate /auth and /matter-demo redirect
    const guest = await context.browser().newContext()
    const gPage = await guest.newPage()
    gPage.on('pageerror', (err) => pageErrors.push(err.message))
    await gPage.goto('/auth')
    await waitWorld(gPage)
    await expect(gPage.locator('.gate-enter')).toContainText('Войти через Google')
    await gPage.goto('/matter-demo')
    await expect(gPage).toHaveURL(/\/world-demo$/)
    await guest.close()

    expect(pageErrors).toEqual([])
  })
})

test.describe('New World on 390px phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('Tasks guild signs do not clip off-screen and key rooms fit 390px without overflow', async ({
    page,
    context,
  }) => {
    await login(context, 'c', 'world')
    const pageErrors = []
    page.on('pageerror', (err) => pageErrors.push(err.message))

    await page.goto('/app/tasks')
    await waitWorld(page)
    const signs = page.locator('.guild-sign')
    await expect(signs).toHaveCount(4)
    for (let i = 0; i < 4; i++) {
      const box = await signs.nth(i).boundingBox()
      expect(box, `sign ${i} boundingBox`).not.toBeNull()
      expect(box.x, `sign ${i} left edge inside 390px viewport`).toBeGreaterThanOrEqual(-1)
      expect(box.x + box.width, `sign ${i} right edge inside 390px viewport`).toBeLessThanOrEqual(
        391,
      )
    }

    for (const route of ['/app', '/app/tasks', '/app/diary', '/app/board', '/app/learning', '/app/profile']) {
      await page.goto(route)
      await waitWorld(page)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow, `390px ${route} overflow`).toBeLessThanOrEqual(1)
    }

    expect(pageErrors).toEqual([])
  })
})
