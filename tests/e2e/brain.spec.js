import { execFile } from 'node:child_process'
import {
  copyFileSync,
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
    signKey: path.join(dir, 'chronicle-sign.key'),
    /** The code from the message about changes that wait. */
    code: (out) => /approve ([0-9a-f]{8})/.exec(out)?.[1],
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
    // the user carries the signing key to the second computer
    copyFileSync(pc.signKey, laptop.signKey)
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
    const asked = (await pc.run()).out
    expect(asked).toContain('team.md')
    expect(pc.has('team.md')).toBe(false)
    await pc.run('approve', pc.code(asked))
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

test('a text changed on the site reaches a computer only signed or approved', async ({
  playwright,
}) => {
  test.setTimeout(180000)
  const a = await client(playwright)
  const app = await call(a, '/api/profile/ai-apps', 'POST', { name: 'Signed', computer: true }, 201)
  const pc = computer(app.key),
    laptop = computer(app.key),
    stranger = computer(app.key)
  const claudeFile = (one) => path.join(one.dir, 'CLAUDE.md')
  const claude = (one) => readFileSync(claudeFile(one), 'utf8')
  const onSite = async (name) => {
    const found = (await call(a, '/api/brain')).files.find((file) => file.path === name)
    return found && call(a, '/api/brain/files/' + found.id)
  }
  // whoever is signed in on the site can do all of this without the signing key
  const edit = async (name, content) =>
    call(a, '/api/brain/files', 'PUT', {
      path: name,
      content,
      base_version: (await onSite(name))?.version ?? 0,
    })
  const signatures = async () => (await call(a, '/api/brain/signatures')).items
  let note = await call(a, '/api/notes', 'POST', { title: 'CLAUDE.md' }, 201)
  const editNote = async (text) => {
    note = await call(a, '/api/notes/' + note.id)
    note = await call(a, '/api/notes/' + note.id, 'PATCH', {
      version: note.version,
      document: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
      },
    })
  }
  try {
    writeFileSync(claudeFile(pc), '')
    // the test above signed with a key that is gone, as after losing a computer
    const start = (await pc.run('new-key')).out
    expect(start).toContain('новый ключ подписи')
    // files other tests left on the site
    if (pc.code(start)) await pc.run('approve', pc.code(start))
    writeFileSync(claudeFile(pc), 'my rules')
    pc.write('rules.md', 'one')
    pc.write('me/about.md', 'about me')
    await pc.run()
    const secret = readFileSync(pc.signKey, 'utf8').trim()
    copyFileSync(pc.signKey, laptop.signKey)
    // signed by the first computer: the second one takes it without questions
    writeFileSync(claudeFile(laptop), 'my rules')
    const pulled = (await laptop.run()).out
    expect(pulled).toContain('rules.md')
    expect(pulled).not.toContain('approve')
    expect(laptop.read('me/about.md')).toBe('about me')
    const names = (await signatures()).map((one) => one.name)
    for (const name of ['note:CLAUDE.md', 'brain:rules.md', 'brain:me/about.md'])
      expect(names).toContain(name)
    // the signing key stays at home
    for (const route of ['/api/brain/signatures', '/api/brain', '/api/profile/export'])
      expect(JSON.stringify(await call(a, route))).not.toContain(secret)

    // the site is taken over: a changed file, a new one, a deletion and new rules
    await edit('rules.md', 'evil rules')
    await edit('new.md', 'evil new')
    const about = await onSite('me/about.md')
    await call(a, `/api/brain/files/${about.id}?version=${about.version}`, 'DELETE')
    await editNote('evil claude')
    for (let time = 0; time < 2; time++) {
      const { out } = await laptop.run()
      for (const name of ['CLAUDE.md', 'rules.md', 'new.md', 'about.md (удалён)'])
        expect(out).toContain(name)
      expect(out).not.toContain('evil')
      expect(claude(laptop)).toBe('my rules')
      expect(laptop.read('rules.md')).toBe('one')
      expect(laptop.has('new.md')).toBe(false)
      expect(laptop.read('me/about.md')).toBe('about me')
    }
    // a "yes" is for the exact texts that were shown
    const old = laptop.code((await laptop.run()).out)
    await edit('new.md', 'evil two')
    const next = laptop.code((await laptop.run()).out)
    expect(next).not.toBe(old)
    expect((await laptop.run('approve', old)).out).toContain('код не подходит')
    expect(laptop.has('new.md')).toBe(false)

    // the user says no: the computer's own version goes back to the site
    await laptop.run('resolve')
    await laptop.run('resolve-brain', 'rules.md')
    await laptop.run('resolve-brain', 'new.md')
    await laptop.run('resolve-brain', 'me/about.md')
    expect((await laptop.run()).out).not.toContain('approve')
    expect((await onSite('rules.md')).content).toBe('one')
    expect(await onSite('new.md')).toBeUndefined()
    expect((await onSite('me/about.md')).content).toBe('about me')
    expect((await call(a, '/api/notes/' + note.id)).content).toBe('my rules')
    expect((await pc.run()).out).not.toContain('approve')
    expect(claude(pc)).toBe('my rules')

    // the user says yes: the text is taken, signed, and the other computer takes it by itself
    await edit('rules.md', 'mine from the site')
    await editNote('new rules of mine')
    const yes = await laptop.run()
    await laptop.run('approve', laptop.code(yes.out))
    expect(laptop.read('rules.md')).toBe('mine from the site')
    expect(claude(laptop)).toBe('new rules of mine')
    expect(readFileSync(path.join(laptop.dir, 'chronicle-backup/brain/rules.md'), 'utf8')).toBe(
      'one',
    )
    expect((await pc.run()).out).not.toContain('approve')
    expect(pc.read('rules.md')).toBe('mine from the site')
    expect(claude(pc)).toBe('new rules of mine')

    // an old signed text, or a signature moved to another file, is not enough
    const signed = (await signatures()).find((one) => one.name === 'brain:rules.md')
    pc.write('rules.md', 'newer')
    await pc.run()
    await laptop.run()
    expect(laptop.read('rules.md')).toBe('newer')
    await edit('rules.md', 'mine from the site')
    await edit('copy.md', 'mine from the site')
    const { saved } = await call(a, '/api/brain/signatures', 'POST', {
      items: [signed, { ...signed, name: 'brain:copy.md' }],
    })
    expect(saved.sort()).toEqual(['brain:copy.md', 'brain:rules.md'])
    const replay = (await laptop.run()).out
    expect(replay).toContain('approve')
    expect(laptop.read('rules.md')).toBe('newer')
    expect(laptop.has('copy.md')).toBe(false)
    // a signature for a text the site does not hold is not stored
    expect(
      (
        await call(a, '/api/brain/signatures', 'POST', {
          items: [{ ...signed, hash: 'a'.repeat(64) }],
        })
      ).saved,
    ).toEqual([])
    await call(a, '/api/brain/signatures', 'POST', { items: [{ name: 'x' }] }, 400)
    // a connection with the notes alone reaches the signature of CLAUDE.md and no other
    const notes = await call(
      a,
      '/api/profile/ai-apps',
      'POST',
      { name: 'Notes', computer: true, sections: ['notes'] },
      201,
    )
    const headers = { Authorization: 'Bearer ' + notes.key }
    const seen = await a.get('/api/brain/signatures', { headers })
    expect((await seen.json()).items.map((one) => one.name)).toEqual(['note:CLAUDE.md'])
    const stored = await a.post('/api/brain/signatures', { headers, data: { items: [signed] } })
    expect((await stored.json()).saved).toEqual([])
    await call(a, '/api/profile/ai-apps?id=' + notes.id, 'DELETE')

    // a computer without the key makes none of its own while another one signs
    writeFileSync(claudeFile(stranger), '')
    expect((await stranger.run()).out).toContain('Перенесите с него файл')
    expect(existsSync(stranger.signKey)).toBe(false)
    expect(stranger.has('rules.md')).toBe(false)
  } finally {
    for (const one of [pc, laptop, stranger]) rmSync(one.dir, { recursive: true, force: true })
    for (const file of (await call(a, '/api/brain')).files)
      if (file.path !== 'team.md')
        await call(a, `/api/brain/files/${file.id}?version=${file.version}`, 'DELETE')
    await call(a, '/api/profile/ai-apps?id=' + app.id, 'DELETE')
    note = await call(a, '/api/notes/' + note.id)
    await call(a, '/api/notes/' + note.id, 'PATCH', { version: note.version, deleted: true })
  }
  await a.dispose()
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
