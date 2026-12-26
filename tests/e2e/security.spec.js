import { createHash, randomBytes } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { test, expect } from '@playwright/test'
import { login, client, call, unique, baseURL } from './helpers'

const MARK = 'only-for-a-' + Date.now()
const today = new Date().toISOString().slice(0, 10)

/** One object of every kind for account A. */
async function fill(a) {
  const make = (route, data, status = 201) => call(a, route, 'POST', data, status)
  const text = (label) => `${MARK} ${label}`
  const ids = {}
  ids.taskFolder = (
    await make('/api/folders', { name: text('f').slice(0, 90), entity_type: 'task' })
  ).id
  ids.taskFolder2 = (
    await make('/api/folders', { name: text('f2').slice(0, 90), entity_type: 'task' })
  ).id
  ids.noteFolder = (
    await make('/api/folders', { name: text('n').slice(0, 90), entity_type: 'note' })
  ).id
  const task = await make('/api/tasks', { title: text('task'), folder_id: ids.taskFolder })
  ids.task = task.id
  ids.taskTime = task.updated_at
  ids.task2 = (await make('/api/tasks', { title: text('task 2') })).id
  ids.taskLink = (await make('/api/tasks/links', { from_id: ids.task, to_id: ids.task2 })).id
  ids.folderLink = (
    await make('/api/folders/links', { from_id: ids.taskFolder, to_id: ids.taskFolder2 })
  ).id
  ids.note = (await make('/api/notes', { title: text('note'), folder_id: ids.noteFolder })).id
  ids.habit = (await make('/api/habits', { name: text('habit'), frequency: 'daily' })).id
  const block = { day: today, start_min: 600, end_min: 660, title: text('block') }
  ids.block = (await make('/api/schedule', block)).id
  ids.block2 = (await make('/api/schedule', { ...block, start_min: 700, end_min: 760 })).id
  ids.blockLink = (await make('/api/schedule/links', { from_id: ids.block, to_id: ids.block2 })).id
  ids.plan = (await make('/api/day-plans', { ...block, title: text('plan') })).id
  ids.map = (await make('/api/learning/maps', { title: text('map') })).id
  ids.node = (await make(`/api/learning/maps/${ids.map}/nodes`, { title: text('node') })).id
  ids.node2 = (await make(`/api/learning/maps/${ids.map}/nodes`, { title: text('node 2') })).id
  ids.edge = (
    await make(`/api/learning/maps/${ids.map}/edges`, { from_id: ids.node, to_id: ids.node2 })
  ).id
  ids.material = (
    await make(`/api/learning/nodes/${ids.node}/materials`, { kind: 'note', title: text('m') })
  ).id
  ids.doc = (await make('/api/learning/docs', { title: text('doc'), map_id: ids.map })).id
  ids.subject = (await make('/api/learning/subjects', { title: text('subject') })).id
  ids.exam = (await make('/api/learning/exams', { title: text('exam'), map_id: ids.map })).id
  await make(`/api/learning/exams/${ids.exam}/cards`, {
    cards: [{ question: text('q'), answer: text('a') }],
  })
  ids.card = (await call(a, '/api/learning/exams/' + ids.exam)).list[0].id
  ids.experiment = (await make('/api/experiments', { title: text('experiment') })).id
  ids.brain = (
    await call(a, '/api/brain/files', 'PUT', {
      path: `private/${MARK}.md`,
      content: text('brain'),
      base_version: 0,
    })
  ).id
  return ids
}

/** Every request account B can make with A's ids: [method, path, body]. */
const attacks = (i, own) => [
  ['PATCH', `/api/tasks/${i.task}`, { title: 'B', expected_updated_at: i.taskTime }],
  ['DELETE', `/api/tasks/${i.task}`],
  ['POST', '/api/tasks', { title: 'B', folder_id: i.taskFolder }],
  ['PATCH', `/api/tasks/${own.task}`, { folder_id: i.taskFolder }],
  ['POST', '/api/tasks/links', { from_id: own.task, to_id: i.task }],
  ['DELETE', `/api/tasks/links/${i.taskLink}`],
  ['PUT', '/api/tasks/canvas', { positions: [{ id: i.task, x: 1, y: 1 }] }],
  ['PATCH', `/api/folders/${i.taskFolder}`, { name: 'B' }],
  ['DELETE', `/api/folders/${i.taskFolder}`],
  ['POST', '/api/folders', { name: 'B', entity_type: 'task', parent_id: i.taskFolder }],
  ['POST', '/api/folders/links', { from_id: i.taskFolder, to_id: i.taskFolder2 }],
  ['DELETE', `/api/folders/links/${i.folderLink}`],
  ['PUT', '/api/folders/canvas', { positions: [{ id: i.taskFolder, x: 1, y: 1 }] }],
  ['GET', `/api/notes/${i.note}`],
  ['PATCH', `/api/notes/${i.note}`, { version: 1, title: 'B' }],
  ['DELETE', `/api/notes/${i.note}`, { version: 1, confirm: 'DELETE' }],
  ['POST', '/api/notes', { title: 'B', folder_id: i.noteFolder }],
  ['PATCH', `/api/habits/${i.habit}`, { name: 'B', frequency: 'daily' }],
  ['DELETE', `/api/habits/${i.habit}`],
  ['PUT', `/api/habits/${i.habit}/log`, { date: today, completed: true }],
  ['PATCH', '/api/habits/order', { ids: [i.habit] }],
  ['PATCH', `/api/schedule/${i.block}`, { title: 'B' }],
  ['DELETE', `/api/schedule/${i.block}`],
  ['POST', '/api/schedule/links', { from_id: i.block, to_id: i.block2 }],
  ['DELETE', `/api/schedule/links/${i.blockLink}`],
  ['PUT', '/api/schedule/canvas', { day: today, positions: [{ id: i.block, x: 1, y: 1 }] }],
  ['PATCH', `/api/day-plans/${i.plan}`, { title: 'B' }],
  ['DELETE', `/api/day-plans/${i.plan}`],
  ['GET', `/api/learning/maps/${i.map}`],
  ['PATCH', `/api/learning/maps/${i.map}`, { title: 'B' }],
  ['DELETE', `/api/learning/maps/${i.map}`],
  ['POST', '/api/learning/maps', { title: 'B', parent_id: i.map }],
  ['POST', `/api/learning/maps/${i.map}/nodes`, { title: 'B' }],
  ['POST', `/api/learning/maps/${i.map}/edges`, { from_id: i.node2, to_id: i.node }],
  ['POST', `/api/learning/maps/${i.map}/apply`, { nodes: [], edges: [] }],
  ['PUT', `/api/learning/maps/${i.map}/positions`, { positions: [{ id: i.node, x: 1, y: 1 }] }],
  ['PATCH', `/api/learning/nodes/${i.node}`, { title: 'B' }],
  ['DELETE', `/api/learning/nodes/${i.node}`],
  ['POST', `/api/learning/nodes/${i.node}/materials`, { kind: 'note', title: 'B' }],
  ['PATCH', `/api/learning/materials/${i.material}`, { title: 'B' }],
  ['DELETE', `/api/learning/materials/${i.material}`],
  ['DELETE', `/api/learning/edges/${i.edge}`],
  ['GET', `/api/learning/docs/${i.doc}`],
  ['PATCH', `/api/learning/docs/${i.doc}`, { version: 1, title: 'B' }],
  ['DELETE', `/api/learning/docs/${i.doc}`],
  ['POST', '/api/learning/docs', { title: 'B', map_id: i.map }],
  ['POST', '/api/learning/docs', { title: 'B', node_id: i.node }],
  ['PATCH', `/api/learning/subjects/${i.subject}`, { title: 'B' }],
  ['DELETE', `/api/learning/subjects/${i.subject}`],
  ['GET', `/api/learning/exams/${i.exam}`],
  ['PATCH', `/api/learning/exams/${i.exam}`, { title: 'B' }],
  ['DELETE', `/api/learning/exams/${i.exam}`],
  ['POST', '/api/learning/exams', { title: 'B', map_id: i.map }],
  ['POST', `/api/learning/exams/${i.exam}/cards`, { cards: [{ question: 'B', answer: 'B' }] }],
  ['PATCH', `/api/learning/cards/${i.card}`, { question: 'B' }],
  ['DELETE', `/api/learning/cards/${i.card}`],
  ['POST', `/api/learning/cards/${i.card}/review`, { grade: 'good' }],
  ['GET', `/api/experiments/${i.experiment}`],
  ['PATCH', `/api/experiments/${i.experiment}`, { version: 1, title: 'B' }],
  ['DELETE', `/api/experiments/${i.experiment}`],
  ['GET', `/api/brain/files/${i.brain}`],
  ['DELETE', `/api/brain/files/${i.brain}?version=1`],
  ['POST', `/api/quests/${i.task}/reroll`],
]

const LISTS = [
  '/api/tasks',
  '/api/tasks/links',
  '/api/folders?entity_type=task',
  '/api/folders?entity_type=note',
  '/api/folders/links',
  '/api/notes',
  '/api/habits',
  '/api/challenges',
  '/api/diary',
  '/api/schedule?day=' + today,
  '/api/schedule/links?day=' + today,
  '/api/timetable',
  '/api/day-plans?from=' + today,
  '/api/learning/maps',
  '/api/learning/tree',
  '/api/learning/graph',
  '/api/learning/summary',
  '/api/learning/docs',
  '/api/learning/subjects',
  '/api/learning/exams',
  '/api/experiments',
  '/api/lab',
  '/api/brain',
  '/api/calendar-feeds',
  '/api/focus',
  '/api/quests',
  '/api/hub',
  '/api/profile',
  '/api/profile/export',
]

test('account B cannot read, change or delete anything of account A by id', async ({
  playwright,
}) => {
  test.setTimeout(240000)
  const a = await client(playwright),
    b = await client(playwright, 'b')
  const ids = await fill(a)
  const own = { task: (await call(b, '/api/tasks', 'POST', { title: unique('B own') }, 201)).id }
  const snapshot = async () => {
    const { exported_at, brain_devices, ...data } = await call(a, '/api/profile/export') // eslint-disable-line no-unused-vars
    return data
  }
  const before = await snapshot()
  const failures = []
  for (const [method, route, data] of attacks(ids, own)) {
    const response = await b.fetch(route, { method, ...(data === undefined ? {} : { data }) })
    const body = await response.text()
    // 409 is habits/order: "the list changed"
    if (![404, 409].includes(response.status()) || body.includes(MARK))
      failures.push(`${method} ${route}: ${response.status()} ${body.slice(0, 120)}`)
  }
  for (const route of LISTS) {
    const response = await b.get(route)
    const body = await response.text()
    if (response.status() !== 200 || body.includes(MARK))
      failures.push(`GET ${route}: ${response.status()} ${body.slice(0, 120)}`)
  }
  expect(failures).toEqual([])
  expect(await snapshot()).toEqual(before)
  // leave nothing that other tests could stumble over on a second run
  for (const route of [
    `/api/tasks/${ids.task}`,
    `/api/tasks/${ids.task2}`,
    `/api/learning/subjects/${ids.subject}`,
    `/api/learning/exams/${ids.exam}`,
    `/api/learning/maps/${ids.map}`,
  ])
    await call(a, route, 'DELETE')
  await a.dispose()
  await b.dispose()
})

test('every API route refuses a visitor who has not signed in', async ({ playwright }) => {
  test.setTimeout(240000)
  // these answer without a session on purpose: public lab, sign-in, OAuth, secrets of their own
  const open = /^\/api\/(auth|lab|oauth\/(register|revoke|token)|mcp)(\/|$)/
  const root = path.resolve('app/api')
  const routes = (dir) =>
    readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name)
      return statSync(full).isDirectory() ? routes(full) : name === 'route.js' ? [full] : []
    })
  const anon = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { Origin: baseURL },
  })
  const failures = []
  const work = routes(root).flatMap((file) => {
    const route =
      '/api/' +
      path
        .relative(root, path.dirname(file))
        .replaceAll('\\', '/')
        .replace(/\[[^\]]+\]/g, '1')
    if (open.test(route)) return []
    const source = readFileSync(file, 'utf8')
    return ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
      .filter((method) => new RegExp(`export (const|async function) ${method}\\b`).test(source))
      .map((method) => [method, route])
  })
  expect(work.length).toBeGreaterThan(80)
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let item = work.pop(); item; item = work.pop()) {
        const [method, route] = item
        const response = await anon.fetch(route, {
          method,
          ...(method === 'GET' ? {} : { data: {} }),
        })
        if (response.status() !== 401) failures.push(`${method} ${route}: ${response.status()}`)
      }
    }),
  )
  expect(failures).toEqual([])
  await anon.dispose()
})

/** MCP and REST with a Bearer token, the way an AI app calls them. */
function agent(anon, token) {
  const headers = { Authorization: 'Bearer ' + token }
  return {
    rest: (method, route, data) =>
      anon.fetch(route, { method, headers, ...(data === undefined ? {} : { data }) }),
    async rpc(method, params) {
      const response = await anon.post('/api/mcp', {
        headers,
        data: { jsonrpc: '2.0', id: 1, method, params },
      })
      return (await response.json()).result
    },
    tool(name, args) {
      return this.rpc('tools/call', { name, arguments: args })
    },
    async names() {
      return (await this.rpc('tools/list', {})).tools.map((one) => one.name)
    },
  }
}

test('CLAUDE.md and Brain change only through a connection allowed to do it', async ({
  playwright,
}) => {
  test.setTimeout(180000)
  const a = await client(playwright)
  const anon = await playwright.request.newContext({ baseURL })
  const makeKey = (data) => call(a, '/api/profile/ai-apps', 'POST', data, 201)
  const plain = await makeKey({ name: 'Plain' }),
    mine = await makeKey({ name: 'Mine', computer: true }),
    reader = await makeKey({ name: 'Reader', computer: true, read_only: true })
  expect([plain.computer, mine.computer, reader.computer]).toEqual([false, true, false])
  const app = agent(anon, plain.key),
    pc = agent(anon, mine.key)
  let note = await call(a, '/api/notes', 'POST', { title: 'CLAUDE.md', content: 'rules' }, 201)
  const other = await call(a, '/api/notes', 'POST', { title: unique('Ideas') }, 201)
  const file = await call(a, '/api/brain/files', 'PUT', {
    path: 'guard.md',
    content: 'mine',
    base_version: 0,
  })
  const team = await call(a, '/api/brain/team')
  try {
    const tools = [
      ['create_note', { title: 'CLAUDE.md', content: 'x' }],
      ['update_note', { id: note.id, version: note.version, content: 'x' }],
      ['update_note', { id: other.id, version: other.version, title: 'CLAUDE.md' }],
      ['brain_write', { path: 'guard.md', content: 'x', base_version: file.version }],
      ['brain_write', { path: 'new.md', content: 'x', base_version: 0 }],
    ]
    const calls = [
      ['POST', '/api/notes', { title: 'CLAUDE.md', content: 'x' }],
      ['PATCH', `/api/notes/${note.id}`, { version: note.version, title: 'x' }],
      ['PUT', `/api/notes/${note.id}`, { version: note.version, deleted: true }],
      ['PATCH', `/api/notes/${other.id}`, { version: other.version, title: 'CLAUDE.md' }],
      ['DELETE', `/api/notes/${note.id}`, { version: note.version, confirm: 'DELETE' }],
      ['PUT', '/api/brain/files', { path: 'guard.md', content: 'x', base_version: file.version }],
      ['DELETE', `/api/brain/files/${file.id}?version=${file.version}`],
      ['PUT', '/api/brain/team', team],
    ]
    for (const [name, args] of tools) {
      const result = await app.tool(name, args)
      expect(result.isError, name).toBe(true)
      expect(result.content[0].text).toContain('SYNC_NOT_ALLOWED')
    }
    for (const [method, route, data] of calls) {
      const response = await app.rest(method, route, data)
      expect(response.status(), `${method} ${route}`).toBe(403)
      expect((await response.json()).code).toBe('SYNC_NOT_ALLOWED')
      // the same request through the general tool
      const [pathname, search] = route.split('?')
      const result = await app.tool('api_call', {
        method,
        path: pathname,
        ...(search ? { query: Object.fromEntries(new URLSearchParams(search)) } : {}),
        ...(data ? { body: data } : {}),
      })
      expect(result.isError, `api_call ${method} ${route}`).toBe(true)
    }
    expect((await call(a, `/api/notes/${note.id}`)).content).toBe('rules')
    expect((await call(a, `/api/brain/files/${file.id}`)).content).toBe('mine')
    expect(await app.names()).not.toContain('brain_write')

    // the rest of the account still works for it, and reading is not affected
    expect((await app.tool('brain_read', { path: 'guard.md' })).isError).toBeFalsy()
    expect(
      (await app.tool('update_note', { id: other.id, version: other.version, content: 'ok' }))
        .isError,
    ).toBeFalsy()

    // the user's own computer
    expect(await pc.names()).toContain('brain_write')
    const saved = await pc.tool('update_note', {
      id: note.id,
      version: note.version,
      content: 'from my computer',
    })
    expect(saved.isError).toBeFalsy()
    expect(
      (
        await pc.tool('brain_write', {
          path: 'guard.md',
          content: 'from my computer',
          base_version: file.version,
        })
      ).isError,
    ).toBeFalsy()
    // read-only wins over the box
    expect(
      (await agent(anon, reader.key).tool('brain_write', { path: 'x.md' })).content[0].text,
    ).toContain('READ_ONLY')
    const listed = await call(a, '/api/profile/ai-apps')
    expect(listed.find((one) => one.grant_id === mine.id).computer).toBe(true)
    expect(listed.find((one) => one.grant_id === plain.id).computer).toBe(false)
  } finally {
    note = await call(a, `/api/notes/${note.id}`)
    await call(a, `/api/notes/${note.id}`, 'PATCH', { version: note.version, deleted: true })
    const now = await call(a, `/api/brain/files/${file.id}`)
    await call(a, `/api/brain/files/${file.id}?version=${now.version}`, 'DELETE')
    for (const one of [plain, mine, reader])
      await call(a, '/api/profile/ai-apps?id=' + one.id, 'DELETE')
  }
  // a disconnected key stops at once
  expect((await pc.rest('GET', '/api/notes')).status()).toBe(401)
  await a.dispose()
  await anon.dispose()
})

test('the approval screen says what an app gets, and the extra permission is off by default', async ({
  page,
  context,
  playwright,
}) => {
  test.setTimeout(180000)
  await login(context)
  const anon = await playwright.request.newContext({ baseURL })
  const redirect_uri = 'https://assistant.example.invalid/callback'
  const { client_id } = await (
    await anon.post('/api/oauth/register', {
      data: { client_name: 'ChatGPT', redirect_uris: [redirect_uri] },
    })
  ).json()
  let landed = null
  await page.route('https://assistant.example.invalid/**', (route) => {
    landed = route.request().url()
    return route.fulfill({ status: 200, body: 'ok' })
  })
  const approve = async (computer) => {
    const code_verifier = randomBytes(32).toString('base64url')
    landed = null
    await page.goto(
      '/oauth/authorize?' +
        new URLSearchParams({
          response_type: 'code',
          client_id,
          redirect_uri,
          code_challenge: createHash('sha256').update(code_verifier).digest('base64url'),
          code_challenge_method: 'S256',
        }),
    )
    const card = page.locator('.consent-card')
    // the personal sections start closed
    for (const [name, on] of [
      ['Задачи', true],
      ['«Мозг»', true],
      ['Дневник', false],
      ['Личная папка me в «Мозге»', false],
    ])
      await expect(card.getByRole('checkbox', { name, exact: true })).toBeChecked({ checked: on })
    await expect(card).toContainText('assistant.example.invalid')
    const box = page.getByRole('checkbox', { name: /CLAUDE\.md/ })
    await expect(box).not.toBeChecked()
    if (computer) await box.check()
    await page.getByRole('button', { name: 'Разрешить', exact: true }).click()
    await expect.poll(() => landed).toBeTruthy()
    const token = (form) => anon.post('/api/oauth/token', { form: { client_id, ...form } })
    const first = await (
      await token({
        grant_type: 'authorization_code',
        code: new URL(landed).searchParams.get('code'),
        redirect_uri,
        code_verifier,
      })
    ).json()
    const next = await (
      await token({ grant_type: 'refresh_token', refresh_token: first.refresh_token })
    ).json()
    return next.access_token
  }
  // checked after a refresh: the permission neither appears nor gets lost
  expect(await agent(anon, await approve(false)).names()).not.toContain('brain_write')
  expect(await agent(anon, await approve(true)).names()).toContain('brain_write')
  const a = await client(playwright)
  for (const one of await call(a, '/api/profile/ai-apps'))
    if (one.client_name === 'ChatGPT')
      await call(a, '/api/profile/ai-apps?id=' + one.grant_id, 'DELETE')
  await a.dispose()
  await anon.dispose()
})

const TOKEN_CLOSED = 'SECTION_CLOSED'

test('an AI app sees only the sections the user opened for it', async ({ playwright }) => {
  test.setTimeout(180000)
  const a = await client(playwright)
  const anon = await playwright.request.newContext({ baseURL })
  const makeKey = (data) => call(a, '/api/profile/ai-apps', 'POST', data, 201)
  const usual = await makeKey({ name: 'Usual' }),
    tasks = await makeKey({ name: 'Tasks', sections: ['tasks'] }),
    pc = await makeKey({ name: 'Computer', computer: true })
  expect(usual.sections).not.toContain('diary')
  expect(usual.sections).not.toContain('me')
  expect(pc.sections).toContain('me')
  await call(a, '/api/profile/ai-apps', 'POST', { name: 'X', sections: ['all'] }, 400)
  const mark = 'about-me-' + Date.now()
  const save = (path) =>
    call(a, '/api/brain/files', 'PUT', { path, content: mark, base_version: 0 })
  const personal = await save(`me/${mark}.md`),
    shared = await save(`web-${mark}.md`)
  const folder = await call(
    a,
    '/api/folders',
    'POST',
    { name: unique('Note folder'), entity_type: 'note' },
    201,
  )
  const closed = async (one, method, route, data) => {
    const response = await one.rest(method, route, data)
    const text = await response.text()
    expect(response.status(), `${method} ${route}: ${text}`).toBe(403)
    expect(JSON.parse(text).code).toBe(TOKEN_CLOSED)
    expect(text).not.toContain(mark)
  }
  try {
    // the usual choice: everything but the diary and the personal folder
    const app = agent(anon, usual.key)
    await closed(app, 'GET', '/api/diary')
    await closed(app, 'GET', '/api/diary/' + today)
    await closed(app, 'GET', '/api/profile/export')
    await closed(app, 'GET', `/api/brain/files/${personal.id}`)
    const refused = await app.tool('brain_read', { path: `me/${mark}.md` })
    expect(refused.isError).toBe(true)
    expect(refused.content[0].text).toContain(TOKEN_CLOSED)
    expect((await app.tool('api_get', { path: '/api/diary' })).isError).toBe(true)
    expect((await app.tool('brain_read', { path: `web-${mark}.md` })).isError).toBeFalsy()
    for (const answer of [
      await app.tool('brain_list', {}),
      await (await app.rest('GET', '/api/brain')).json(),
      await (
        await app.rest('POST', '/api/brain/sync', { device: 'x', agent: 'gpt', known: {} })
      ).json(),
    ]) {
      const text = JSON.stringify(answer)
      expect(text).toContain(`web-${mark}.md`)
      expect(text).not.toContain(`me/${mark}.md`)
    }
    const hub = await (await app.rest('GET', '/api/hub')).json()
    expect(hub).toHaveProperty('tasks')
    expect(hub).not.toHaveProperty('diary')

    // one section
    const narrow = agent(anon, tasks.key)
    const names = await narrow.names()
    expect(names).toContain('list_tasks')
    for (const name of ['list_notes', 'sync_claude_md', 'brain_read', 'list_timetable'])
      expect(names).not.toContain(name)
    expect((await narrow.rest('GET', '/api/tasks')).status()).toBe(200)
    for (const route of [
      '/api/notes',
      '/api/brain',
      '/api/brain/team',
      '/api/brain/signatures',
      '/api/habits',
      '/api/challenges',
      '/api/schedule?day=' + today,
      '/api/timetable',
      '/api/learning/tree',
      '/api/experiments',
      '/api/folders?entity_type=note',
    ])
      await closed(narrow, 'GET', route)
    await closed(narrow, 'PATCH', `/api/folders/${folder.id}`, { name: 'x' })
    await closed(narrow, 'DELETE', `/api/folders/${folder.id}`)
    await closed(narrow, 'POST', '/api/folders', { name: 'x', entity_type: 'note' })
    expect((await narrow.tool('list_notes', {})).content[0].text).toContain(TOKEN_CLOSED)
    expect((await narrow.tool('sync_claude_md', { known_version: 0 })).isError).toBe(true)
    expect(JSON.stringify(await narrow.tool('list_folders', {}))).not.toContain(folder.name)
    expect((await narrow.tool('list_folders', { entity_type: 'note' })).isError).toBe(true)
    expect((await narrow.tool('create_folder', { name: 'x', entity_type: 'note' })).isError).toBe(
      true,
    )
    expect(Object.keys(await (await narrow.rest('GET', '/api/hub')).json()).sort()).toEqual([
      'tasks',
      'today',
    ])

    // the user's own computer keeps the whole folder
    expect(
      (await agent(anon, pc.key).tool('brain_read', { path: `me/${mark}.md` })).isError,
    ).toBeFalsy()

    // another choice applies to the very next request; the app cannot make it itself
    const change = (id, sections, computer = false) =>
      call(a, '/api/profile/ai-apps', 'PATCH', { id, sections, computer })
    expect(
      (
        await app.rest('PATCH', '/api/profile/ai-apps', {
          id: usual.id,
          sections: ['diary'],
          computer: true,
        })
      ).status(),
    ).toBe(403)
    await change(usual.id, ['diary'])
    expect((await app.rest('GET', '/api/diary')).status()).toBe(200)
    await closed(app, 'GET', '/api/tasks')
    await change(pc.id, ['brain'])
    await closed(agent(anon, pc.key), 'GET', `/api/brain/files/${personal.id}`)
    expect(await agent(anon, pc.key).names()).not.toContain('brain_write')
    const b = await client(playwright, 'b')
    await call(
      b,
      '/api/profile/ai-apps',
      'PATCH',
      { id: usual.id, sections: ['tasks'], computer: false },
      404,
    )
    await b.dispose()
  } finally {
    for (const one of [personal, shared])
      await call(a, `/api/brain/files/${one.id}?version=${one.version}`, 'DELETE')
    await call(a, `/api/folders/${folder.id}`, 'DELETE')
    for (const one of [usual, tasks, pc])
      await call(a, '/api/profile/ai-apps?id=' + one.id, 'DELETE')
  }
  await a.dispose()
  await anon.dispose()
})

test('Profile: the sections of a connection are changed with ticks', async ({
  page,
  context,
  playwright,
}) => {
  test.setTimeout(180000)
  await login(context)
  const a = await client(playwright)
  const name = unique('Gemini')
  const { id } = await call(a, '/api/profile/ai-apps', 'POST', { name }, 201)
  await page.goto('/app/profile')
  const row = page.locator('.ai-apps-list li', { hasText: name })
  await expect(row).toContainText('Видит: Задачи')
  await row.getByRole('button', { name: 'Доступ' }).click()
  await row.getByRole('checkbox', { name: 'Заметки', exact: true }).uncheck()
  await row.getByRole('checkbox', { name: 'Личная папка me в «Мозге»' }).check()
  // closing Brain closes the folder inside it
  await row.getByRole('checkbox', { name: '«Мозг»', exact: true }).uncheck()
  await expect(row.getByRole('checkbox', { name: 'Личная папка me в «Мозге»' })).not.toBeChecked()
  await page.screenshot({ path: 'test-results/ai-apps-sections.png' })
  await row.getByRole('button', { name: 'Сохранить доступ' }).click()
  await expect(row.getByRole('button', { name: 'Сохранить доступ' })).toHaveCount(0)
  await expect(row).not.toContainText('Заметки')
  const saved = (await call(a, '/api/profile/ai-apps')).find((one) => one.grant_id === id)
  for (const section of ['notes', 'brain', 'me', 'diary'])
    expect(saved.sections).not.toContain(section)
  await call(a, '/api/profile/ai-apps?id=' + id, 'DELETE')
  await a.dispose()
})

test('signing out ends notifications on that device, and keys when asked', async ({
  playwright,
}) => {
  // these sessions belong to this test alone; a second run needs a fresh test server
  const main = await client(playwright, 'c'),
    phone = await client(playwright, 'c-phone'),
    laptop = await client(playwright, 'c-laptop'),
    anon = await playwright.request.newContext({ baseURL })
  const subscribe = (one, device) =>
    call(
      one,
      '/api/push',
      'POST',
      {
        device,
        subscription: {
          endpoint: `https://no-such-host.notify.windows.com/w/?token=${device}-${Date.now()}`,
          keys: { p256dh: 'BNcR', auth: 'tBHI' },
        },
      },
      201,
    )
  const devices = async () => (await call(main, '/api/push')).devices.map((one) => one.device)
  await subscribe(main, 'Windows')
  await subscribe(phone, 'iPhone')
  await subscribe(laptop, 'Linux')
  expect(await devices()).toEqual(['Windows', 'iPhone', 'Linux'])

  const { csrfToken } = await (await phone.get('/api/auth/csrf')).json()
  const cookies = (await phone.storageState()).cookies.map((one) => `${one.name}=${one.value}`)
  await phone.post('/api/auth/signout', {
    headers: {
      Cookie: ['next-auth.session-token=chronicle-test-session-c-phone', ...cookies].join('; '),
    },
    form: { csrfToken, callbackUrl: baseURL + '/auth', json: 'true' },
  })
  expect((await phone.get('/api/profile')).status()).toBe(401)
  expect(await devices()).toEqual(['Windows', 'Linux'])

  const { key } = await call(main, '/api/profile/ai-apps', 'POST', { name: 'Key' }, 201)
  const app = agent(anon, key)
  // an app cannot sign up a device of its own for the user's reminders
  expect((await app.rest('POST', '/api/push', {})).status()).toBe(403)
  await call(main, '/api/profile/sessions', 'DELETE')
  expect((await laptop.get('/api/profile')).status()).toBe(401)
  expect(await devices()).toEqual(['Windows'])
  expect((await app.rest('GET', '/api/tasks')).status()).toBe(200)

  expect(await call(main, '/api/profile/sessions?ai_apps=1', 'DELETE')).toMatchObject({
    ai_apps: 1,
  })
  expect((await app.rest('GET', '/api/tasks')).status()).toBe(401)
  expect(await call(main, '/api/profile/ai-apps')).toEqual([])
  expect(await devices()).toEqual(['Windows'])
  for (const one of [main, phone, laptop, anon]) await one.dispose()
})

test('pages carry protective headers and run nothing but their own scripts', async ({
  page,
  context,
}) => {
  test.setTimeout(400000)
  const blocked = []
  await page.exposeFunction('reportBlocked', (text) => blocked.push(text))
  await page.addInitScript(() =>
    document.addEventListener('securitypolicyviolation', (event) =>
      window.reportBlocked(`${location.pathname}: ${event.violatedDirective} ${event.blockedURI}`),
    ),
  )
  const visit = async (route) => {
    const response = await page.goto(route)
    const headers = response.headers()
    expect(headers['x-frame-options'], route).toBe('DENY')
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin')
    expect(headers['permissions-policy']).toContain('camera=()')
    expect(headers['x-powered-by']).toBeUndefined()
    const policy = headers['content-security-policy']
    expect(policy).toContain("frame-ancestors 'none'")
    expect(policy).toContain("object-src 'none'")
    // only a built site shows that the 3D models need it: `next dev` allows eval as a whole
    expect(policy).toContain("'wasm-unsafe-eval'")
    const nonce = /'nonce-([^']+)'/.exec(policy)[1]
    // every script in the page has this answer's nonce
    const html = await response.text()
    const scripts = html.match(/<script\b[^>]*>/g) || []
    expect(scripts.length).toBeGreaterThan(0)
    expect(scripts.filter((tag) => !tag.includes(`nonce="${nonce}"`))).toEqual([])
    return nonce
  }
  const first = await visit('/auth')
  await expect(page.getByRole('button', { name: /Google/ }).first()).toBeVisible()
  expect(await visit('/auth')).not.toBe(first)
  await visit('/lab')
  await visit('/world-demo')
  await expect(page.locator('.world')).toHaveAttribute('data-state', /lit|blind/, { timeout: 30000 })
  await login(context)
  for (const route of [
    '/app',
    '/app/tasks',
    '/app/board',
    '/app/habits',
    '/app/schedule',
    '/app/calendar',
    '/app/notes',
    '/app/diary',
    '/app/learning',
    '/app/lab',
    '/app/brain',
    '/app/office',
    '/app/profile',
    '/app/progress',
  ]) {
    await visit(route)
    // the page came alive: React has taken over the markup
    await page.waitForFunction(() =>
      Object.keys(document.querySelector('main') ?? {}).some((key) => key.startsWith('__react')),
    )
  }
  await expect(page.locator('model-viewer, .relic-poster').first()).toBeVisible()
  await page.waitForTimeout(1500)
  expect(blocked).toEqual([])

  // a script that got into the page some other way does not run
  await page.evaluate(() => {
    const script = document.createElement('script')
    script.textContent = 'window.injected = true'
    document.body.append(script)
    const image = document.createElement('div')
    image.innerHTML = '<img src="data:," onerror="window.injected = true">'
    document.body.append(image)
  })
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => window.injected)).toBeUndefined()
  expect(blocked.length).toBeGreaterThan(0)

  const api = await page.request.get('/api/tasks')
  expect(api.headers()['content-security-policy']).toContain("default-src 'none'")
  expect(api.headers()['x-content-type-options']).toBe('nosniff')
})
