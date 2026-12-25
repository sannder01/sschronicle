import { execFile } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import path from 'node:path'
import { test, expect } from '@playwright/test'
import { login, client, call, baseURL } from './helpers'

/** A pretend computer: its own .claude folder and the real sync script. */
function computer(key) {
  const dir = mkdtempSync(path.join(tmpdir(), 'chronicle-brain-'))
  const file = (name) => path.join(dir, 'brain', name)
  return {
    dir,
    has: (name) => existsSync(file(name)),
    read: (name) => readFileSync(file(name), 'utf8'),
    write(name, text) {
      mkdirSync(path.dirname(file(name)), { recursive: true })
      writeFileSync(file(name), text)
    },
    remove: (name) => unlinkSync(file(name)),
    run: (...args) =>
      new Promise((resolve) => {
        const child = execFile(
          process.execPath,
          ['scripts/chronicle-sync.mjs', ...(args.length ? args : ['start'])],
          {
            env: {
              ...process.env,
              CHRONICLE_DIR: dir,
              CHRONICLE_KEY: key,
              CHRONICLE_MCP_URL: baseURL + '/api/mcp',
            },
          },
          (error, stdout, stderr) => resolve({ code: error?.code ?? 0, out: stdout + stderr }),
        )
        child.stdin.end()
      }),
  }
}

test('two computers share the brain folder: edits, deletions, conflicts, secrets', async ({
  playwright,
}) => {
  test.setTimeout(180000)
  const a = await client(playwright),
    b = await client(playwright, 'b')
  const { key } = await call(
    a,
    '/api/profile/ai-apps',
    'POST',
    { name: 'Brain test', computer: true },
    201,
  )
  // CLAUDE.md itself is a note
  const claude = await call(a, '/api/notes', 'POST', { title: 'CLAUDE.md' }, 201)
  const pc = computer(key),
    laptop = computer(key)
  for (const one of [pc, laptop]) writeFileSync(path.join(one.dir, 'CLAUDE.md'), '')
  try {
    pc.write('web/libs.md', 'one\r\n')
    expect((await pc.run()).out).toContain('залил web/libs.md')
    expect((await laptop.run()).out).toMatch(/подтянул .*web\/libs\.md/)
    expect(laptop.read('web/libs.md')).toBe('one\n')
    // nothing changed: silence
    expect((await laptop.run()).out).not.toContain('Мозг')

    // an edit goes the other way
    laptop.write('web/libs.md', 'two\n')
    await laptop.run()
    await pc.run()
    expect(pc.read('web/libs.md')).toBe('two\n')

    // both edited: nothing is overwritten until it is resolved
    pc.write('web/libs.md', 'from pc\n')
    laptop.write('web/libs.md', 'from laptop\n')
    await pc.run()
    expect((await laptop.run()).out).toContain('изменены и здесь, и на сайте')
    expect(laptop.read('web/libs.md')).toBe('from laptop\n')
    expect(readFileSync(path.join(laptop.dir, 'brain-conflicts/web/libs.md'), 'utf8')).toBe(
      'from pc\n',
    )
    laptop.write('web/libs.md', 'merged\n')
    expect((await laptop.run('resolve-brain', 'web/libs.md')).out).toContain('залил web/libs.md')
    await pc.run()
    expect(pc.read('web/libs.md')).toBe('merged\n')

    // keys never leave the computer
    pc.write('keys.txt', 'sk-' + 'a1'.repeat(15))
    expect((await pc.run()).out).toContain('похоже на ключ')
    pc.remove('keys.txt')

    // a deletion reaches the other computer, but a lost folder is restored
    pc.write('keep.md', 'keep')
    await pc.run()
    await laptop.run()
    pc.remove('web/libs.md')
    await pc.run()
    await laptop.run()
    expect(laptop.has('web/libs.md')).toBe(false)
    expect(laptop.has('keep.md')).toBe(true)
    rmSync(path.join(laptop.dir, 'brain'), { recursive: true })
    await laptop.run()
    expect(laptop.read('keep.md')).toBe('keep')

    // the scheme makes team.md; a local edit of it is put back
    const team = await call(a, '/api/brain/team')
    await call(a, '/api/brain/team', 'PUT', team)
    await call(a, '/api/brain/team', 'PUT', team, 409)
    await pc.run()
    expect(pc.read('team.md')).toContain('# Команда агентов')
    const original = pc.read('team.md')
    pc.write('team.md', 'hacked')
    await pc.run()
    expect(pc.read('team.md')).toBe(original)

    // other people see none of it
    expect((await call(b, '/api/brain')).files).toEqual([])
    const mine = await call(a, '/api/brain')
    expect(mine.devices.map((one) => one.name)).toContain(hostname().slice(0, 60))
    await call(b, '/api/brain/files/' + mine.files[0].id, 'GET', undefined, 404)
    expect((await call(a, '/api/profile/export')).brain_files.length).toBeGreaterThan(0)

    // an AI without the script uses MCP tools
    const tool = async (name, args) => {
      const response = await a.post('/api/mcp', {
        headers: { Authorization: 'Bearer ' + key },
        data: {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args },
        },
      })
      return (await response.json()).result
    }
    const written = await tool('brain_write', {
      path: 'from-gemini.md',
      content: 'hi',
      base_version: 0,
      author: 'Gemini',
    })
    expect(written.structuredContent.updated_by).toBe('Gemini')
    expect((await tool('brain_read', { path: 'from-gemini.md' })).structuredContent.content).toBe(
      'hi',
    )
    expect(
      (await tool('brain_write', { path: '../x.md', content: '', base_version: 0 })).isError,
    ).toBe(true)
  } finally {
    for (const one of [pc, laptop]) rmSync(one.dir, { recursive: true, force: true })
    for (const file of (await call(a, '/api/brain')).files)
      if (file.path !== 'team.md')
        await call(a, `/api/brain/files/${file.id}?version=${file.version}`, 'DELETE')
    const app = (await call(a, '/api/profile/ai-apps')).find?.((x) => x.name === 'Brain test')
    if (app) await call(a, '/api/profile/ai-apps?id=' + app.grant_id, 'DELETE')
    await call(a, '/api/notes/' + claude.id, 'PATCH', { version: claude.version, deleted: true })
  }
})

test('the Brain page: a file and the agent scheme', async ({ page, context }) => {
  test.setTimeout(180000)
  await login(context)
  const problems = []
  page.on('pageerror', (error) => problems.push(error.message))
  await page.goto('/app/brain')
  await page.getByRole('button', { name: 'Новый файл' }).click()
  await page.getByLabel('Имя').fill('заметка для ИИ')
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  // while the dialog plays its closing animation the page under it takes no typing
  await expect(page.getByRole('dialog')).toBeHidden()
  const text = page.getByLabel('Текст файла')
  await text.fill('Привет, Gemini')
  await page.getByRole('button', { name: 'Сохранить' }).click()
  await expect(page.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  await expect(text).toHaveValue('Привет, Gemini')
  await page.screenshot({ path: 'test-results/brain-files.png' })

  await page.getByRole('tab', { name: 'Агенты' }).click()
  await expect(page.locator('.agent-node')).toHaveCount(5)
  await page.locator('.agent-node', { hasText: 'Ресёрч' }).click()
  // the test database can be reused, so the text is new every time
  const role = 'Ищет статьи ' + Date.now()
  await page.getByLabel('Роль').fill(role)
  await page.screenshot({ path: 'test-results/brain-team.png' })
  await page.locator('.agent-bar').getByRole('button', { name: 'Сохранить' }).click()
  await expect(page.locator('.agent-bar').getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  await page.getByRole('tab', { name: 'Файлы' }).click()
  await page.getByRole('button', { name: /team\.md/ }).click()
  await expect(text).toHaveValue(new RegExp(role))

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('tab', { name: 'Агенты' }).click()
  await page.screenshot({ path: 'test-results/brain-phone.png' })
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'no sideways scroll',
  ).toBe(true)
  expect(problems).toEqual([])
})
