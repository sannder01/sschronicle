import { test, expect } from '@playwright/test'
import { call, client, login, unique } from './helpers'

const OTHER_PLACES = [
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

async function waitWorld(page, place = null) {
  await expect(page.locator('.world')).toHaveAttribute('data-state', /lit|blind/, { timeout: 30000 })
  if (place) {
    await expect(page.locator(`main.frame[data-place="${place}"][data-state="here"]`)).toBeVisible({
      timeout: 30000,
    })
  }
}

async function goPlace(page, key) {
  await page.locator('.hud-compass').click()
  const compass = page.locator('dialog.compass[open]')
  await expect(compass).toBeVisible()
  const href = key === 'home' ? '/app' : `/app/${key}`
  await compass.locator(`a[href="${href}"]`).click()
  await expect(page.locator(`main.frame[data-place="${key}"][data-state="here"]`)).toBeVisible({
    timeout: 30000,
  })
}

test.describe('authenticated New World against live PostgreSQL', () => {
  test('all 17 rooms load via single persistent canvas with zero API or runtime errors', async ({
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

    await page.goto('/app')
    await waitWorld(page, 'home')
    await expect(page.locator('.world > canvas')).toHaveCount(1)
    await page.evaluate(() => {
      window.__liveCanvas = document.querySelector('.world > canvas')
    })

    for (const key of OTHER_PLACES) {
      await goPlace(page, key)
      const sameCanvas = await page.evaluate(
        () => document.querySelector('.world > canvas') === window.__liveCanvas,
      )
      expect(sameCanvas, `single canvas across ${key}`).toBe(true)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow, `/app/${key} horizontal overflow`).toBeLessThanOrEqual(1)
    }

    expect(apiErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('Tasks guild hall CRUD and Spell quick-create note opening cleanly', async ({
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
    const spellNoteTitle = unique('Свиток заклинания')

    await page.goto('/app/tasks')
    await waitWorld(page, 'tasks')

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
    await fDialog.getByRole('button', { name: 'Закрыть' }).click()

    // Spell: create note directly and verify it opens on the Notes desk even if /api/notes was cached
    await page.locator('.hud-crystal').click()
    const spell = page.locator('dialog.spell[open]')
    await expect(spell).toBeVisible()
    await spell.locator('.spell-line').fill(spellNoteTitle)
    await spell.locator('.spell-runes').getByRole('button', { name: 'Заметка' }).click()
    await expect(page).toHaveURL(/\/app\/notes\?folder=all&note=\d+/)
    await expect(page.locator('.note-title-input')).toHaveValue(spellNoteTitle, { timeout: 15000 })
    await page.getByRole('button', { name: 'В корзину' }).click()
    await expect(page).toHaveURL(/\/app\/notes$/)
    await page.getByRole('button', { name: /Корзина \(жаровня\)/ }).click()
    await page.locator('.arc-card', { hasText: spellNoteTitle }).click()
    await page.getByRole('button', { name: 'Сжечь' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Сжечь' }).click()
    await expect(page).toHaveURL(/\/app\/notes$/)

    expect(apiErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('Habits, Challenges, Notes (rapid pin+autosave), Diary CRUD against live Postgres', async ({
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
    await waitWorld(page, 'habits')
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

    // 2. Challenges: create, light torch, edit, restart, delete
    const chalName = unique('Лабиринт')
    const chalEdited = `${chalName} II`
    await goPlace(page, 'challenges')
    await page.getByRole('button', { name: 'Новый челлендж' }).click()
    await page.locator('dialog[open]').getByLabel('Название').fill(chalName)
    await page.locator('dialog[open]').getByRole('button', { name: 'Открыть вход' }).click()
    await expect(page).toHaveURL(/\/app\/challenges\/\d+/)
    await expect(page.locator('.floor-stone')).toContainText(chalName)
    await page.locator('.floor-actions').getByRole('button', { name: 'Зажечь факел' }).click()
    await expect(page.locator('.floor-actions').getByRole('button', { name: 'Пройден' })).toBeVisible()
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

    // 3. Notes: create, type title and IMMEDIATELY pin (before 650ms debounce) -> both must persist!
    const noteTitle = unique('Свиток заметки')
    await goPlace(page, 'notes')
    await page.getByRole('button', { name: 'Новый лист' }).click()
    await expect(page).toHaveURL(/\/app\/notes\?note=\d+/)
    await page.locator('.note-title-input').fill(noteTitle)
    await page.getByRole('button', { name: 'Закрепить' }).click()
    await expect(page.getByRole('button', { name: 'Закреплено' })).toBeVisible()
    await expect(page.locator('.note-state')).toHaveText('Сохранено', { timeout: 10000 })
    await page.getByRole('button', { name: 'В корзину' }).click()
    await expect(page).toHaveURL(/\/app\/notes$/)
    await page.getByRole('button', { name: /Корзина \(жаровня\)/ }).click()
    await expect(page.locator('.arc-card', { hasText: noteTitle })).toBeVisible()
    await page.locator('.arc-card', { hasText: noteTitle }).click()
    await page.getByRole('button', { name: 'Сжечь' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Сжечь' }).click()
    await expect(page).toHaveURL(/\/app\/notes$/)

    // 4. Diary: open book, write entry, verify persisted across reload
    const diaryLine = unique('Запись у камина')
    await goPlace(page, 'diary')
    const openBook = page.getByRole('button', { name: /Открыть дневник|Дневник/ }).first()
    if (await openBook.isVisible()) await openBook.click()
    const editor = page.locator('.diary-page .ProseMirror, .spread .ProseMirror').first()
    await expect(editor).toBeVisible({ timeout: 20000 })
    await editor.click()
    await page.keyboard.type(diaryLine)
    await expect(page.locator('.diary-state, .spread')).toContainText(/сохранен/i, { timeout: 15000 })
    await page.reload()
    await waitWorld(page, 'diary')
    const reopen = page.getByRole('button', { name: /Открыть дневник|Дневник/ }).first()
    if (await reopen.isVisible()) await reopen.click()
    await expect(page.locator('.diary-page .ProseMirror, .spread .ProseMirror').first()).toContainText(
      diaryLine,
      { timeout: 20000 },
    )

    expect(apiErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('Learning dome drag & CRUD, Board folder/task drag & roads, Lab autosave & public /lab', async ({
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
    await waitWorld(page, 'learning')
    await page.locator('.lib-book-add').click()
    await page.locator('dialog[open]').getByLabel('Название курса или темы').fill(mapName)
    await page.locator('dialog[open]').getByRole('button', { name: 'Создать том' }).click()
    await expect(page).toHaveURL(/\/app\/learning\?map=\d+/)

    await page.getByRole('button', { name: 'Новая звезда' }).click()
    await page.locator('dialog[open]').getByLabel('Название темы').fill(starName)
    await page.locator('dialog[open]').getByRole('button', { name: 'Добавить', exact: true }).click()
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    const star = page.locator('.dome-star', { hasText: starName })
    await expect(star).toBeVisible()

    const sBox = await star.boundingBox()
    expect(sBox).not.toBeNull()
    const putPosPromise = page.waitForResponse(
      (r) => /\/api\/learning\/maps\/\d+\/positions$/.test(new URL(r.url()).pathname) && r.request().method() === 'PUT',
    )
    await page.mouse.move(sBox.x + sBox.width / 2, sBox.y + sBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(sBox.x + sBox.width / 2 + 80, sBox.y + sBox.height / 2 + 45, { steps: 6 })
    await page.mouse.up()
    expect((await putPosPromise).status()).toBe(200)
    await expect(page.locator('dialog[open]')).toHaveCount(0)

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

    await page.getByRole('button', { name: 'Удалить карту' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Удалить' }).click()
    await expect(page).toHaveURL(/\/app\/learning$/)

    // 2. Board: drag folder (PUT /api/folders/canvas), drag task (PUT /api/tasks/canvas), draw & delete road
    const f1 = await call(api, '/api/folders', 'POST', { name: unique('Крепость'), entity_type: 'task' }, 201)
    const t1 = await call(api, '/api/tasks', 'POST', { title: unique('Поселение А') }, 201)
    const t2 = await call(api, '/api/tasks', 'POST', { title: unique('Поселение Б') }, 201)
    await goPlace(page, 'board')
    const cityNode = page.locator('.map-city', { hasText: f1.name })
    await expect(cityNode).toBeVisible()
    const cBox = await cityNode.boundingBox()
    expect(cBox).not.toBeNull()
    const folderCanvasPut = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/folders/canvas' && r.request().method() === 'PUT',
    )
    await page.mouse.move(cBox.x + cBox.width / 2, cBox.y + cBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(cBox.x + cBox.width / 2 + 70, cBox.y + cBox.height / 2 + 30, { steps: 6 })
    await page.mouse.up()
    expect((await folderCanvasPut).status()).toBe(200)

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

    await page.waitForTimeout(260)
    await townA.locator('.map-road-btn').click()
    await expect(page.locator('.map-road-hint')).toBeVisible()
    await page.locator('.map-town', { hasText: t2.title }).click()
    await expect(page.locator('.map-road-minor')).toHaveCount(1)
    await page.locator('.map-road-cut').first().click({ force: true })
    await expect(page.locator('.map-road-minor')).toHaveCount(0)
    await call(api, `/api/tasks/${t1.id}`, 'DELETE')
    await call(api, `/api/tasks/${t2.id}`, 'DELETE')
    await call(api, `/api/folders/${f1.id}`, 'DELETE')

    // 3. Lab: rapid title + body edits BOTH saved (no debounce clobbering), publish, public /lab, delete
    const expTitle = unique('Алхимический опыт')
    await goPlace(page, 'lab')
    await page.getByRole('button', { name: /Новый опыт/ }).click()
    await expect(page).toHaveURL(/\/app\/lab\/\d+/)
    await page.locator('.lab-journal-title').fill(expTitle)
    const labEditor = page.locator('.lab-journal-body .ProseMirror')
    await labEditor.click()
    await page.keyboard.type('Проверяем публикацию опыта в открытую лабораторию.')
    await expect(page.locator('.lab-save-state')).toHaveText('Сохранено', { timeout: 10000 })
    // Reload BEFORE publishing to prove both title and body were persisted by autosave
    await page.reload()
    await waitWorld(page, 'lab')
    await expect(page.locator('.lab-journal-title')).toHaveValue(expTitle)
    await expect(page.locator('.lab-journal-body .ProseMirror')).toContainText(
      'Проверяем публикацию опыта в открытую лабораторию.',
    )

    await page.getByRole('button', { name: 'Опубликовать' }).click()
    await expect(page.getByRole('button', { name: 'Снять с публикации' })).toBeVisible()

    const guest = await page.context().browser().newContext()
    const gPage = await guest.newPage()
    await gPage.goto('/lab')
    await waitWorld(gPage)
    await expect(gPage.locator('.publab-card', { hasText: expTitle })).toBeVisible()
    await gPage.locator('.publab-card-title', { hasText: expTitle }).click()
    await waitWorld(gPage)
    await expect(gPage.locator('.publab-article h1')).toHaveText(expTitle)
    await guest.close()

    await page.getByRole('button', { name: 'Удалить опыт' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Удалить' }).click()
    await expect(page).toHaveURL(/\/app\/lab$/)

    expect(apiErrors).toEqual([])
    expect(pageErrors).toEqual([])
    await api.dispose()
  })

  test('Brain crystals & AI team, Office devices, Schedule, Calendar HTML5 DnD, Focus timer', async ({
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

    // 1. Brain: crystal CRUD + AI team save
    const crystalPath = `notes/world-test-${Date.now()}.md`
    await page.goto('/app/brain')
    await waitWorld(page, 'brain')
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

    // 2. Office: create & delete device key
    const devName = unique('Кузница')
    await goPlace(page, 'office')
    await page.getByRole('button', { name: /Устройства/ }).click()
    const oDialog = page.locator('dialog[open]')
    await oDialog.getByLabel('Новое устройство').fill(devName)
    await oDialog.getByRole('button', { name: 'Выковать ключ' }).click()
    await expect(oDialog.locator('.forge-key-box code')).toContainText('co_')
    await oDialog.locator('.forge-devices li', { hasText: devName }).getByRole('button', { name: 'Отключить' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Отключить' }).click()
    await expect(oDialog.locator('.forge-devices li', { hasText: devName })).toHaveCount(0)
    await oDialog.getByRole('button', { name: 'Закрыть' }).click()

    // 3. Schedule: add weekly entry, verify visible, delete
    const schedTitle = unique('Пара магии')
    await goPlace(page, 'schedule')
    await page.getByRole('button', { name: 'Новое дело' }).click()
    const schedDialog = page.locator('dialog[open]')
    await schedDialog.getByLabel('Название').fill(schedTitle)
    await schedDialog.getByRole('button', { name: 'Добавить' }).click()
    await expect(page.locator('.shop-sign', { hasText: schedTitle })).toBeVisible()
    await page.locator('.shop-sign-open', { hasText: schedTitle }).click()
    await page.locator('dialog[open]').getByRole('button', { name: 'Удалить' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Удалить' }).click()
    await expect(page.locator('.shop-sign', { hasText: schedTitle })).toHaveCount(0)

    // 4. Calendar: add task on today's moon, drag-and-drop onto another moon, click-move same moon cancels cleanly, delete
    const calTask = unique('Лунная задача')
    await goPlace(page, 'calendar')
    await page.getByRole('button', { name: 'Задача на день' }).click()
    await page.locator('dialog[open]').getByLabel('Название').fill(calTask)
    await page.locator('dialog[open]').getByRole('button', { name: 'Добавить', exact: true }).click()
    const calItem = page.locator('.obs-day-list li', { hasText: calTask })
    await expect(calItem).toBeVisible()

    // Real HTML5 drag-and-drop onto another moon
    const targetMoon = page.locator('.obs-moon:not([data-selected])').first()
    const dndPatch = page.waitForResponse(
      (r) => /\/api\/tasks\/\d+$/.test(new URL(r.url()).pathname) && r.request().method() === 'PATCH',
    )
    await calItem.dragTo(targetMoon)
    expect((await dndPatch).status()).toBe(200)
    await expect(page.locator('.obs-day-list', { hasText: calTask })).toBeVisible()

    // Click-move to same moon cancels move mode cleanly
    await page.locator('.obs-day-list li', { hasText: calTask }).getByRole('button', { name: /Перенести на другую луну/ }).click()
    await expect(page.locator('.obs-moving')).toBeVisible()
    await page.locator('.obs-moon[data-selected]').click()
    await expect(page.locator('.obs-moving')).toHaveCount(0)

    await page.locator('.obs-task-btn', { hasText: calTask }).click()
    await page.locator('dialog[open]').getByRole('button', { name: 'Удалить' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Да, удалить' }).click()
    await expect(page.locator('.obs-day-list', { hasText: calTask })).toHaveCount(0)

    // 5. Focus: light candle, pause, stop
    await goPlace(page, 'focus')
    await page.getByRole('button', { name: 'Зажечь свечу' }).click()
    await expect(page.getByRole('button', { name: 'Пауза' })).toBeVisible()
    await page.getByRole('button', { name: 'Пауза' }).click()
    await expect(page.getByRole('button', { name: 'Продолжить' })).toBeVisible()
    await page.getByRole('button', { name: 'Потушить' }).click()
    await expect(page.getByRole('button', { name: 'Зажечь свечу' })).toBeVisible()

    expect(apiErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('Profile Mirror/Keys/AI sheets match live Postgres API, version switch both ways, Gate /auth', async ({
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

    await page.goto('/app/profile')
    await waitWorld(page, 'profile')

    // 1. Magic mirror: valid avatar_id ('purple') saves with 200 OK
    await page.getByRole('button', { name: /Зеркало мага/ }).click()
    const mirror = page.locator('dialog[open]')
    await mirror.locator('label[title="purple"]').click()
    const profilePatch = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/profile' && r.request().method() === 'PATCH',
    )
    await mirror.getByRole('button', { name: 'Сохранить' }).click()
    expect((await profilePatch).status()).toBe(200)
    await expect(mirror).toHaveCount(0)

    // 2. KeysSheet: create personal key, verify real client_name renders, revoke via grant_id
    const keyLabel = unique('Агент мира')
    await page.getByRole('button', { name: /ИИ-приложения и ключи/ }).click()
    const keysDialog = page.locator('dialog[open]')
    await keysDialog.getByPlaceholder('Например: Рабочий ПК').fill(keyLabel)
    await keysDialog.getByRole('button', { name: 'Создать ключ' }).click()
    await expect(keysDialog.locator('.attic-key-card code')).toContainText('ck_')
    const keyRow = keysDialog.locator('.attic-apps li', { hasText: keyLabel })
    await expect(keyRow).toBeVisible()
    await keyRow.getByRole('button', { name: 'Отозвать' }).click()
    await page.locator('dialog.asking[open]').getByRole('button', { name: 'Отозвать' }).click()
    await expect(keyRow).toHaveCount(0)
    await keysDialog.getByRole('button', { name: 'Закрыть' }).click()

    // 3. AiSheet: lists real server providers (Groq & Google Gemini, never nonexistent OpenAI)
    await page.getByRole('button', { name: /ИИ-помощник и цвета/ }).click()
    const aiDialog = page.locator('dialog[open]')
    await expect(aiDialog).toContainText('Groq')
    await expect(aiDialog).toContainText('Google Gemini')
    await expect(aiDialog).not.toContainText('OpenAI')
    await aiDialog.getByRole('button', { name: 'Закрыть' }).click()

    // 4. Switch to classic and back to New World
    await page.getByRole('button', { name: /Открыть старую версию/ }).click()
    await expect(page.locator('.site-header')).toBeVisible({ timeout: 20000 })
    await expect(page.locator('.world')).toHaveCount(0)

    await page.locator('.site-header').getByRole('link', { name: /Новый мир|Вернуться в новый мир/ }).click()
    await waitWorld(page)
    await expect(page.locator('.world > canvas')).toHaveCount(1)

    // 5. Verify unauthenticated Gate /auth and /matter-demo redirect
    const guest = await context.browser().newContext()
    const gPage = await guest.newPage()
    gPage.on('pageerror', (err) => pageErrors.push(err.message))
    await gPage.goto('/auth')
    await waitWorld(gPage)
    await expect(gPage.locator('.gate-enter')).toContainText('Войти через Google')
    await gPage.goto('/matter-demo')
    await expect(gPage).toHaveURL(/\/world-demo$/)
    await guest.close()

    expect(apiErrors).toEqual([])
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
    await waitWorld(page, 'tasks')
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

    for (const key of ['home', 'diary', 'board', 'learning', 'profile']) {
      await goPlace(page, key)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow, `390px /app/${key} overflow`).toBeLessThanOrEqual(1)
    }

    expect(pageErrors).toEqual([])
  })
})
