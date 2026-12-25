import { test, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { baseURL, call, client, login } from './helpers'

const id = (n) => `${String(n).padStart(8, '0')}-2222-4222-8222-222222222222`
const report = (request, key, data) =>
  request.fetch('/api/office/status', {
    method: 'POST',
    headers: key ? { Authorization: 'Bearer ' + key } : {},
    data,
  })
async function clean(api) {
  const { devices } = await call(api, '/api/office')
  for (const device of devices) await call(api, '/api/office/devices?id=' + device.id, 'DELETE')
}
const connect = (api, name) => call(api, '/api/office/devices', 'POST', { name }, 201)

test.beforeEach(async ({ playwright }) => {
  for (const owner of ['a', 'b']) {
    const api = await client(playwright, owner)
    await clean(api)
    await api.dispose()
  }
})

test('statuses belong to their owner and hold nothing extra', async ({ playwright }) => {
  const a = await client(playwright),
    b = await client(playwright, 'b'),
    outside = await playwright.request.newContext({ baseURL })
  const device = await connect(a, 'Компьютер')
  const sent = await report(outside, device.key, {
    agents: [
      { id: id(1), ai: 'claude', state: 'working', action: 'run', title: 'SECRET', cwd: 'SECRET' },
      { id: id(2), ai: 'codex', state: 'waiting' },
    ],
  })
  expect(sent.status()).toBe(200)

  const mine = await call(a, '/api/office')
  expect(
    mine.agents.map(({ id, ai, state, action, device }) => [id, ai, state, action, device]),
  ).toEqual([
    [id(1), 'claude', 'working', 'run', 'Компьютер'],
    [id(2), 'codex', 'waiting', null, 'Компьютер'],
  ])
  expect(JSON.stringify(mine)).not.toContain('SECRET')
  // neither the key nor its hash comes back
  expect(JSON.stringify(mine)).not.toContain(device.key)
  expect(JSON.stringify(mine)).not.toContain(createHash('sha256').update(device.key).digest('hex'))

  expect(await call(b, '/api/office')).toEqual({ devices: [], agents: [] })
  await call(b, '/api/office/devices?id=' + device.id, 'DELETE', undefined, 404)
  // the same agent number under another account is another agent
  const other = await connect(b, 'Чужой')
  expect(
    (
      await report(outside, other.key, { reset: true, agents: [{ id: id(1), state: 'gone' }] })
    ).status(),
  ).toBe(200)
  expect((await call(a, '/api/office')).agents).toHaveLength(2)

  await call(outside, '/api/office', 'GET', undefined, 401)
  for (const context of [a, b, outside]) await context.dispose()
})

test('a device key opens nothing but the status door', async ({ playwright }) => {
  const a = await client(playwright),
    outside = await playwright.request.newContext({ baseURL })
  const { key, id: device } = await connect(a, 'Облако')
  const headers = { Authorization: 'Bearer ' + key }
  for (const [method, path] of [
    ['GET', '/api/office'],
    ['POST', '/api/office/devices'],
    ['DELETE', '/api/office/devices?id=' + device],
    ['GET', '/api/notes'],
    ['GET', '/api/tasks'],
    ['GET', '/api/brain'],
    ['GET', '/api/profile'],
    ['GET', '/api/profile/export'],
    ['GET', '/api/profile/ai-apps'],
  ]) {
    const response = await outside.fetch(path, {
      method,
      headers: { ...headers, 'Sec-Fetch-Site': 'same-origin' },
      ...(method === 'POST' ? { data: { name: 'x' } } : {}),
    })
    expect(response.status(), method + ' ' + path).toBe(401)
  }
  const mcp = await outside.fetch('/api/mcp', {
    method: 'POST',
    headers,
    data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
  })
  expect(mcp.status()).toBe(401)

  // and the status door opens with nothing but a device key
  const agents = [{ id: id(1), ai: 'claude', state: 'idle' }]
  const personal = await call(a, '/api/profile/ai-apps', 'POST', { name: 'полный' }, 201)
  for (const wrong of [null, personal.key, 'co_' + 'x'.repeat(43), key + 'x'])
    expect((await report(outside, wrong, { agents })).status()).toBe(401)
  expect((await report(a, null, { agents })).status(), 'a browser session').toBe(401)

  // a full key of an AI app cannot look into the office or connect devices
  for (const [method, path] of [
    ['GET', '/api/office'],
    ['POST', '/api/office/devices'],
    ['DELETE', '/api/office/devices?id=' + device],
  ]) {
    const response = await outside.fetch(path, {
      method,
      headers: { Authorization: 'Bearer ' + personal.key },
      ...(method === 'POST' ? { data: { name: 'x' } } : {}),
    })
    expect(response.status(), method + ' ' + path).toBe(403)
  }
  await call(a, '/api/profile/ai-apps?id=' + personal.id, 'DELETE')

  // a disconnected device is refused at once, its agents are gone
  expect((await report(outside, key, { agents })).status()).toBe(200)
  await call(a, '/api/office/devices?id=' + device, 'DELETE')
  expect((await report(outside, key, { agents })).status()).toBe(401)
  expect(await call(a, '/api/office')).toEqual({ devices: [], agents: [] })
  for (const context of [a, outside]) await context.dispose()
})

test('wrong, foreign and oversized requests are refused', async ({ playwright }) => {
  const a = await client(playwright),
    outside = await playwright.request.newContext({ baseURL })
  const { key } = await connect(a, 'Компьютер')
  for (const data of [
    { agents: 'x' },
    { agents: [{ id: "1'; DROP TABLE users", state: 'idle' }] },
    { agents: [{ id: id(1), state: 'SECRET' }] },
    { agents: Array.from({ length: 41 }, (_, n) => ({ id: id(n), state: 'idle' })) },
  ])
    expect((await report(outside, key, data)).status()).toBe(400)
  expect((await report(outside, key, { agents: [], pad: 'x'.repeat(20000) })).status()).toBe(413)
  expect((await call(a, '/api/office')).agents).toEqual([])

  // new ids cannot pile up
  for (let part = 0; part < 3; part++)
    await report(outside, key, {
      agents: Array.from({ length: 40 }, (_, n) => ({ id: id(part * 100 + n), state: 'idle' })),
    })
  expect((await call(a, '/api/office')).agents).toHaveLength(40)

  // another site cannot connect a device in the owner's name
  const cookie = 'next-auth.session-token=chronicle-test-session-a'
  const foreign = await outside.fetch('/api/office/devices', {
    method: 'POST',
    headers: { Cookie: cookie, Origin: 'https://evil.example' },
    data: { name: 'x' },
  })
  expect(foreign.status()).toBe(403)

  for (let n = 1; n < 10; n++) await connect(a, 'Устройство ' + n)
  await call(a, '/api/office/devices', 'POST', { name: 'одиннадцатое' }, 409)
  for (const context of [a, outside]) await context.dispose()
})

/** A stand-in for the local office: one WebSocket server that says a few lines. */
async function localOffice(lines) {
  const server = createServer(),
    sockets = new Set()
  server.on('upgrade', (request, socket) => {
    const accept = createHash('sha1')
      .update(request.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64')
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    )
    sockets.add(socket)
    socket.on('error', () => {})
    // the first frame is the greeting, after it the office tells what it knows
    socket.once('data', () => {
      for (const line of lines) {
        const body = Buffer.from(JSON.stringify(line)),
          head = Buffer.from([0x81, 126, 0, 0])
        head.writeUInt16BE(body.length, 2)
        socket.write(
          Buffer.concat(
            body.length < 126 ? [Buffer.from([0x81, body.length]), body] : [head, body],
          ),
        )
      }
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    port: server.address().port,
    close: () => {
      for (const socket of sockets) socket.destroy()
      return new Promise((resolve) => server.close(resolve))
    },
  }
}

test('the computer relay and the cloud plugin reach the office', async ({ playwright }) => {
  const a = await client(playwright),
    home = await mkdtemp(join(tmpdir(), 'office-home-')),
    office = await localOffice([
      {
        type: 'existingAgents',
        agents: [7],
        folderNames: { 7: 'SECRET' },
        providers: { 7: 'codex' },
      },
      { type: 'agentToolStart', id: 7, toolId: 't', status: 'Running: SECRET' },
      { type: 'agentConversationUpdate', id: 7, message: { role: 'user', text: 'SECRET' } },
    ])
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    TMPDIR: home,
    TEMP: home,
    CHRONICLE_URL: baseURL,
    OFFICE_PORT: String(office.port),
    OFFICE_EVERY: '300',
  }
  const pc = await connect(a, 'Компьютер')
  const relay = spawn(process.execPath, ['public/office/office-sync.mjs'], { env })
  try {
    // the key is asked once and kept in the home folder
    relay.stdin.write(pc.key + '\n')
    await expect
      .poll(async () => (await call(a, '/api/office')).agents.map((x) => [x.ai, x.state, x.action]))
      .toEqual([['codex', 'working', 'run']])
    expect((await readFile(join(home, '.chronicle-office.key'), 'utf8')).trim()).toBe(pc.key)
    // the office is closed: its agents leave
    await office.close()
    await expect.poll(async () => (await call(a, '/api/office')).agents).toEqual([])

    const cloud = await connect(a, 'Облако')
    const hook = (event, extra = {}) =>
      new Promise((resolve) => {
        const child = spawn(process.execPath, ['integrations/chronicle-office/hooks/report.mjs'], {
          env: { ...env, CLAUDE_CODE_REMOTE: 'true', CHRONICLE_OFFICE_KEY: cloud.key, ...extra },
        })
        child.on('close', resolve)
        child.stdin.end(JSON.stringify({ session_id: 's', prompt: 'SECRET', ...event }))
      })
    await hook({ hook_event_name: 'PreToolUse', tool_name: 'Edit' }, { CLAUDE_CODE_REMOTE: '' })
    expect((await call(a, '/api/office')).agents, 'silent outside the cloud').toEqual([])
    expect(await hook({ hook_event_name: 'PreToolUse', tool_name: 'Edit' })).toBe(0)
    await expect
      .poll(async () =>
        (await call(a, '/api/office')).agents.map((x) => [x.device, x.state, x.action]),
      )
      .toEqual([['Облако', 'working', 'write']])
    await hook({ hook_event_name: 'SessionEnd' })
    await expect.poll(async () => (await call(a, '/api/office')).agents).toEqual([])
  } finally {
    relay.kill()
    await rm(home, { recursive: true, force: true, maxRetries: 5 })
    await a.dispose()
  }
})

test('the page shows agents and connects a device', async ({ page, context, playwright }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await login(context)
  const a = await client(playwright),
    outside = await playwright.request.newContext({ baseURL })
  await page.goto('/app/office')
  await expect(page.getByRole('heading', { name: 'Офис', level: 1 })).toBeVisible()
  await expect(page.getByText('Пока только кошка')).toBeVisible()

  await page.getByRole('button', { name: 'Подключить' }).click()
  // a name is text, never markup
  await page.getByLabel('Название устройства').fill('<img src=x onerror=alert(1)>')
  await page.getByRole('button', { name: 'Создать ключ' }).click()
  const key = await page.getByLabel('Ключ', { exact: true }).inputValue()
  expect(key).toMatch(/^co_[\w-]{43}$/)
  await expect(page.getByText('<img src=x onerror=alert(1)>')).toBeVisible()
  await expect(page.locator('.office img')).toHaveCount(0)

  const script = await outside.get(
    await page.getByRole('link', { name: 'office-sync.mjs' }).getAttribute('href'),
  )
  expect(await script.text()).toBe(await readFile('public/office/office-sync.mjs', 'utf8'))

  await report(outside, key, {
    agents: [
      { id: id(1), ai: 'claude', state: 'working', action: 'write' },
      { id: id(2), ai: 'claude', state: 'waiting' },
      { id: id(3), ai: 'codex', state: 'idle' },
    ],
  })
  await page.reload()
  const people = page.getByRole('region', { name: 'Сейчас в офисе' }).getByRole('listitem')
  await expect(people).toHaveCount(3)
  await expect(people.nth(0)).toContainText('Claude 1')
  await expect(people.nth(0)).toContainText('Пишет')
  await expect(people.nth(1)).toContainText('Ждёт ответа')
  await expect(people.nth(2)).toContainText('Codex')
  const picture = page.getByRole('img', { name: /^Офис: Claude 1: пишет/ })
  await expect(picture).toHaveAttribute('data-ready', 'true')
  // something is really drawn
  expect(
    await picture.evaluate((canvas) => {
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
      const colors = new Set()
      for (let i = 0; i < data.length; i += 4004)
        colors.add(data[i] * 65536 + data[i + 1] * 256 + data[i + 2])
      return colors.size
    }),
  ).toBeGreaterThan(20)
  await people.nth(0).getByRole('button').click()
  await expect(page.locator('.office-tip')).toBeVisible()
  await expect(page.locator('.office-tip')).toContainText('Claude 1')

  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBeLessThanOrEqual(0)

  await page.getByRole('button', { name: 'Отключить' }).click()
  await page.getByRole('button', { name: 'Точно отключить' }).click()
  await expect(page.getByText('Пока только кошка')).toBeVisible()
  expect(errors).toEqual([])
  for (const context of [a, outside]) await context.dispose()
})

test('the office is closed without signing in', async ({ page }) => {
  await page.goto('/app/office')
  await expect(page).toHaveURL(/\/auth/)
})
