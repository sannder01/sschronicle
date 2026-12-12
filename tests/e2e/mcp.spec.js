import { createHash, randomBytes } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { login, client, call, unique, baseURL } from './helpers'

const REDIRECT = 'https://app.example.invalid/oauth/callback'

test('AI apps: discovery, registration, approval, tokens, MCP tools, refresh and disconnect', async ({
  page,
  context,
  playwright,
}) => {
  test.setTimeout(180000)
  await login(context)
  const anon = await playwright.request.newContext({ baseURL })

  // 1. an app finds out how to sign in
  const denied = await anon.post('/api/mcp', {
    data: { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
  })
  expect(denied.status()).toBe(401)
  expect(denied.headers()['www-authenticate']).toContain('/.well-known/oauth-protected-resource')
  const resource = await (await anon.get('/.well-known/oauth-protected-resource/api/mcp')).json()
  expect(resource.resource).toMatch(/\/api\/mcp$/)
  const meta = await (await anon.get('/.well-known/oauth-authorization-server')).json()
  expect(meta.code_challenge_methods_supported).toEqual(['S256'])

  // 2. registers itself; bad redirect addresses are refused
  expect(
    (
      await anon.post('/api/oauth/register', { data: { redirect_uris: ['javascript:alert(1)'] } })
    ).status(),
  ).toBe(400)
  const reg = await anon.post('/api/oauth/register', {
    data: { client_name: 'Test AI', redirect_uris: [REDIRECT] },
  })
  expect(reg.status()).toBe(201)
  const { client_id } = await reg.json()

  // 3. the user approves on Chronicle
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const query = new URLSearchParams({
    response_type: 'code',
    client_id,
    redirect_uri: REDIRECT,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'xyz',
  })
  let landed = null
  await page.route('https://app.example.invalid/**', (route) => {
    landed = route.request().url()
    return route.fulfill({ status: 200, body: 'ok' })
  })
  await page.goto('/oauth/authorize?' + query)
  await expect(
    page.getByRole('heading', { name: 'Test AI просит доступ к Chronicle' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Разрешить', exact: true }).click()
  await expect.poll(() => landed).toBeTruthy()
  const back = new URL(landed)
  expect(back.searchParams.get('state')).toBe('xyz')
  const code = back.searchParams.get('code')
  expect(code).toBeTruthy()

  // 4. code → tokens (PKCE checked, code works once)
  const form = (data) => ({ form: data })
  const bad = await anon.post(
    '/api/oauth/token',
    form({
      grant_type: 'authorization_code',
      code,
      client_id,
      redirect_uri: REDIRECT,
      code_verifier: 'x'.repeat(43),
    }),
  )
  expect(bad.status()).toBe(400)
  // the failed attempt used the code up
  const again = await anon.post(
    '/api/oauth/token',
    form({
      grant_type: 'authorization_code',
      code,
      client_id,
      redirect_uri: REDIRECT,
      code_verifier: verifier,
    }),
  )
  expect(again.status()).toBe(400)

  await page.goto('/oauth/authorize?' + query)
  landed = null
  await page.getByRole('button', { name: 'Разрешить', exact: true }).click()
  await expect.poll(() => landed).toBeTruthy()
  const code2 = new URL(landed).searchParams.get('code')
  const tokRes = await anon.post(
    '/api/oauth/token',
    form({
      grant_type: 'authorization_code',
      code: code2,
      client_id,
      redirect_uri: REDIRECT,
      code_verifier: verifier,
    }),
  )
  expect(tokRes.status()).toBe(200)
  const tokens = await tokRes.json()
  expect(tokens.token_type).toBe('Bearer')

  // 5. MCP calls as the user
  const rpc = async (token, method, params, id = 1) => {
    const r = await anon.post('/api/mcp', {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json, text/event-stream' },
      data: { jsonrpc: '2.0', id, method, params },
    })
    expect(r.status()).toBe(200)
    return (await r.json()).result
  }
  const init = await rpc(tokens.access_token, 'initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 't', version: '1' },
  })
  expect(init.serverInfo.name).toBe('chronicle')
  const note = await anon.post('/api/mcp', {
    headers: { Authorization: 'Bearer ' + tokens.access_token },
    data: { jsonrpc: '2.0', method: 'notifications/initialized' },
  })
  expect(note.status()).toBe(202)
  const list = await rpc(tokens.access_token, 'tools/list', {})
  const names = list.tools.map((t) => t.name)
  expect(names).toContain('create_task')
  expect(names).not.toContain('link_account')
  const conn = await rpc(tokens.access_token, 'tools/call', {
    name: 'get_connection',
    arguments: {},
  })
  expect(JSON.parse(conn.content[0].text).connected).toBe(true)
  const title = unique('From AI')
  const created = await rpc(tokens.access_token, 'tools/call', {
    name: 'create_task',
    arguments: { title, priority: 'high' },
  })
  expect(created.isError).toBeFalsy()
  const a = await client(playwright)
  const mine = await call(a, '/api/tasks')
  expect((Array.isArray(mine) ? mine : mine.tasks).some((x) => x.title === title)).toBe(true)
  const wrong = await rpc(tokens.access_token, 'tools/call', {
    name: 'update_task',
    arguments: { id: 1, expected_updated_at: 'x', title: 'y' },
  })
  expect(wrong.isError).toBe(true)

  // 6. refresh rotates: the old refresh token and access token stop working
  const fresh = await (
    await anon.post(
      '/api/oauth/token',
      form({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id }),
    )
  ).json()
  expect(fresh.access_token).toBeTruthy()
  expect(
    (
      await anon.post(
        '/api/oauth/token',
        form({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token }),
      )
    ).status(),
  ).toBe(400)
  expect(
    (
      await anon.post('/api/mcp', {
        headers: { Authorization: 'Bearer ' + tokens.access_token },
        data: { jsonrpc: '2.0', id: 1, method: 'ping' },
      })
    ).status(),
  ).toBe(401)
  await rpc(fresh.access_token, 'ping', {})

  // 7. the user sees the app in Profile and disconnects it
  const apps = await call(a, '/api/profile/ai-apps')
  const app = apps.find((x) => x.client_name === 'Test AI')
  expect(app).toBeTruthy()
  await page.goto('/app/profile')
  await expect(page.getByRole('heading', { name: 'ИИ-приложения' })).toBeVisible()
  await expect(page.locator('.ai-apps-list').getByText('Test AI').first()).toBeVisible()
  await call(a, '/api/profile/ai-apps?id=' + app.grant_id, 'DELETE')
  expect(
    (
      await anon.post('/api/mcp', {
        headers: { Authorization: 'Bearer ' + fresh.access_token },
        data: { jsonrpc: '2.0', id: 1, method: 'ping' },
      })
    ).status(),
  ).toBe(401)
  await a.dispose()
  await anon.dispose()
})

test('approval screen: signed-out users sign in first, unknown apps are refused', async ({
  browser,
}) => {
  const visitor = await browser.newContext()
  const page = await visitor.newPage()
  await page.goto(
    baseURL +
      '/oauth/authorize?client_id=nope&redirect_uri=https://x.invalid/cb&response_type=code',
  )
  await expect(page.getByRole('heading', { name: 'Не получилось подключить' })).toBeVisible()
  const anon = await visitor.request
  const reg = await (
    await anon.post(baseURL + '/api/oauth/register', { data: { redirect_uris: [REDIRECT] } })
  ).json()
  await page.goto(
    baseURL +
      '/oauth/authorize?' +
      new URLSearchParams({
        client_id: reg.client_id,
        redirect_uri: REDIRECT,
        response_type: 'code',
        code_challenge: 'a'.repeat(43),
        code_challenge_method: 'S256',
      }),
  )
  await expect(page).toHaveURL(/\/auth\?next=%2Foauth%2Fauthorize/)
  await visitor.close()
})

test('personal keys: a prompt with a key works without a browser, read-only keys cannot write', async ({
  page,
  context,
  playwright,
}) => {
  await login(context)
  const a = await client(playwright)
  const anon = await playwright.request.newContext({ baseURL })
  const rpc = (key, method, params) =>
    anon.post('/api/mcp', {
      headers: { Authorization: 'Bearer ' + key },
      data: { jsonrpc: '2.0', id: 1, method, params },
    })
  const full = await call(a, '/api/profile/ai-apps', 'POST', { name: 'Codex' }, 201)
  expect(full.key).toMatch(/^ck_/)
  const title = unique('By key')
  const made = await (
    await rpc(full.key, 'tools/call', { name: 'create_task', arguments: { title } })
  ).json()
  expect(made.result.isError).toBeFalsy()

  const ro = await call(a, '/api/profile/ai-apps', 'POST', { name: 'Reader', read_only: true }, 201)
  const tools = (await (await rpc(ro.key, 'tools/list', {})).json()).result.tools.map((x) => x.name)
  expect(tools).toContain('list_tasks')
  expect(tools).not.toContain('create_task')
  const refused = await (
    await rpc(ro.key, 'tools/call', { name: 'create_task', arguments: { title: 'x' } })
  ).json()
  expect(refused.result.isError).toBe(true)
  const read = await (
    await rpc(ro.key, 'tools/call', { name: 'list_tasks', arguments: { query: title } })
  ).json()
  expect(read.result.content[0].text).toContain(title)

  // Profile: two prompt buttons, the key prompt is shown once
  await page.goto('/app/profile')
  await expect(page.getByRole('button', { name: 'Скопировать промпт', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Создать ключ', exact: true }).click()
  await page.getByRole('button', { name: 'Создать и показать промпт', exact: true }).click()
  const prompt = page.getByRole('textbox', { name: 'Промпт с ключом', exact: true })
  await expect(prompt).toHaveValue(/Authorization: Bearer ck_/)
  await expect(page.locator('.ai-apps-list')).toContainText('Reader (ключ)')

  const apps = await call(a, '/api/profile/ai-apps')
  for (const app of apps.filter((x) => /\(ключ\)$/.test(x.client_name)))
    await call(a, '/api/profile/ai-apps?id=' + app.grant_id, 'DELETE')
  expect((await rpc(full.key, 'ping', {})).status()).toBe(401)
  await a.dispose()
  await anon.dispose()
})

test('timetable tools: an AI fills the weekly timetable and reads it back', async ({
  context,
  playwright,
}) => {
  await login(context)
  const a = await client(playwright)
  const anon = await playwright.request.newContext({ baseURL })
  const { key } = await call(a, '/api/profile/ai-apps', 'POST', { name: 'Timetable test' }, 201)
  const tool = async (name, args) =>
    (
      await (
        await anon.post('/api/mcp', {
          headers: { Authorization: 'Bearer ' + key },
          data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
        })
      ).json()
    ).result
  const title = unique('Advanced programming')
  const added = await tool('add_classes', {
    classes: [
      {
        weekdays: [1],
        start: '9:00',
        end: '9:50',
        title,
        room: 'C1.1.354K',
        teacher: 'Kazbekova D.',
        note: 'Practical',
      },
      { weekdays: [2, 4], start: '13:05', end: '13:55', title: title + ' L' },
    ],
  })
  expect(added.isError).toBeFalsy()
  expect(JSON.parse(added.content[0].text).added).toBe(3)
  const listed = JSON.parse((await tool('list_timetable', {})).content[0].text).classes
  const mon = listed.find((c) => c.title === title)
  expect(mon).toMatchObject({ weekday: 1, start: '09:00', end: '09:50', room: 'C1.1.354K' })
  const bad = await tool('add_classes', {
    classes: [{ weekdays: [1], start: '10:00', end: '09:00', title: 'x' }],
  })
  expect(bad.isError).toBe(true)
  const ids = listed.filter((c) => c.title.startsWith(title)).map((c) => c.id)
  expect(JSON.parse((await tool('delete_classes', { ids })).content[0].text).deleted).toBe(3)
  await a.dispose()
  await anon.dispose()
})

test('full control: api_get/api_call reach the whole site, account-level parts stay closed', async ({
  context,
  playwright,
}) => {
  await login(context)
  const a = await client(playwright)
  const anon = await playwright.request.newContext({ baseURL })
  const full = await call(a, '/api/profile/ai-apps', 'POST', { name: 'Full' }, 201)
  const ro = await call(a, '/api/profile/ai-apps', 'POST', { name: 'RO', read_only: true }, 201)
  const tool = async (key, name, args) =>
    (
      await (
        await anon.post('/api/mcp', {
          headers: { Authorization: 'Bearer ' + key },
          data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
        })
      ).json()
    ).result
  const guide = await tool(full.key, 'api_guide', {})
  expect(guide.content[0].text).toContain('/api/habits')

  const name = unique('Read 10 pages')
  const made = await tool(full.key, 'api_call', {
    method: 'POST',
    path: '/api/habits',
    body: { name, frequency: 'daily' },
  })
  expect(made.isError).toBeFalsy()
  const habits = await tool(full.key, 'api_get', { path: '/api/habits' })
  expect(JSON.stringify(habits.structuredContent.data)).toContain(name)
  // the habit is really there for the web app too
  expect(JSON.stringify(await call(a, '/api/habits'))).toContain(name)

  // settings can change, account-level parts cannot
  const prof = await tool(full.key, 'api_call', {
    method: 'PATCH',
    path: '/api/profile',
    body: { settings: { accent: 'teal' } },
  })
  expect(prof.isError).toBeFalsy()
  for (const path of ['/api/profile/account', '/api/profile/ai-apps', '/api/oauth/token'])
    expect((await tool(full.key, 'api_call', { method: 'DELETE', path })).isError).toBe(true)
  // the REST API itself refuses them for tokens, too
  expect(
    (
      await anon.delete('/api/profile/account', {
        headers: { Authorization: 'Bearer ' + full.key },
      })
    ).status(),
  ).toBe(403)
  expect(
    (
      await anon.get('/api/profile/ai-apps', { headers: { Authorization: 'Bearer ' + full.key } })
    ).status(),
  ).toBe(403)

  // a read-only key can read through the API but not write, not even directly
  const tools = (
    await (
      await anon.post('/api/mcp', {
        headers: { Authorization: 'Bearer ' + ro.key },
        data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      })
    ).json()
  ).result.tools.map((t) => t.name)
  expect(tools).toContain('api_get')
  expect(tools).not.toContain('api_call')
  expect((await tool(ro.key, 'api_get', { path: '/api/habits' })).isError).toBeFalsy()
  expect(
    (
      await anon.post('/api/habits', {
        headers: { Authorization: 'Bearer ' + ro.key },
        data: { name: 'x', frequency: 'daily' },
      })
    ).status(),
  ).toBe(403)
  // a made-up token gets nothing
  expect(
    (
      await anon.get('/api/habits', { headers: { Authorization: 'Bearer ck_' + 'x'.repeat(40) } })
    ).status(),
  ).toBe(401)

  await call(a, '/api/profile', 'PATCH', { settings: { accent: 'blue' } })
  for (const app of (await call(a, '/api/profile/ai-apps')).filter((x) =>
    /^(Full|RO) \(ключ\)$/.test(x.client_name),
  ))
    await call(a, '/api/profile/ai-apps?id=' + app.grant_id, 'DELETE')
  await a.dispose()
  await anon.dispose()
})
