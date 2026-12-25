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
    await expect(card).toContainText('дневник')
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
