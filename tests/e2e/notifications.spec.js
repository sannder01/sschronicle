import { test, expect } from '@playwright/test'
import { login, client, call, unique } from './helpers'

test.beforeEach(async ({ context }) => login(context))

const fakeSub = (n) => ({
  subscription: {
    endpoint: `https://push.example.invalid/${n}-${Date.now()}`,
    keys: {
      // a valid P-256 public key and a 16-byte auth secret, both base64url
      p256dh:
        'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
      auth: 'tBHItJI5svbpez7KI4CCXg',
    },
  },
  device: 'iPhone',
})

test('push API: subscribe, prefs, test send, privacy, cron', async ({ playwright }) => {
  const api = await client(playwright)
  const other = await client(playwright, 'b')
  const state = await call(api, '/api/push')
  expect(state.configured).toBe(true)
  expect(state.public_key).toMatch(/^B[\w-]+$/)
  // generated once by the server and kept: the same key on every request
  expect((await call(api, '/api/push')).public_key).toBe(state.public_key)

  const sub = fakeSub('a')
  let after = await call(api, '/api/push', 'POST', sub, 201)
  expect(after.devices.some((d) => d.device === 'iPhone')).toBe(true)
  // the same endpoint again is an update, not a second device
  const count = after.devices.length
  after = await call(api, '/api/push', 'POST', sub, 201)
  expect(after.devices.length).toBe(count)

  await call(api, '/api/push', 'POST', { subscription: { endpoint: 'http://x', keys: {} } }, 400)
  await call(api, '/api/push', 'PATCH', { digest_time: '25:00' }, 400)
  const prefs = await call(api, '/api/push', 'PATCH', { digest_time: '06:45', deadline_1h: false })
  expect(prefs.prefs).toMatchObject({
    digest_time: '06:45',
    deadline_1h: false,
    digest_enabled: true,
  })
  expect(prefs.prefs.reminders).toEqual([1440])
  // custom reminders: any times before the deadline, 0 = at the deadline
  const custom = await call(api, '/api/push', 'PATCH', { reminders: [0, 15, 60, 15] })
  expect(custom.prefs).toMatchObject({ reminders: [60, 15, 0], deadline_1h: true, deadline_1d: false })
  await call(api, '/api/push', 'PATCH', { reminders: [-5] }, 400)
  // a task due in 10 minutes: its "15 min before" reminder is due now
  const tz = (await call(api, '/api/profile')).settings.timezone || 'UTC'
  const soon = new Date(Date.now() + 10 * 60000)
  const local = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(soon)
      .map((p) => [p.type, p.value]),
  )
  await call(
    api,
    '/api/tasks',
    'POST',
    {
      title: unique('Reminder soon'),
      due_date: `${local.year}-${local.month}-${local.day}`,
      due_time: `${local.hour}:${local.minute}`,
    },
    201,
  )

  // the fake push service is unreachable: nothing delivered, reported as such
  const res = await api.fetch('/api/push/test', { method: 'POST', data: { kind: 'digest' } })
  expect(res.status()).toBe(409)

  // another user sees none of it
  expect(
    (await call(other, '/api/push')).devices.some(
      (d) => d.device === 'iPhone' && after.devices.some((x) => x.id === d.id),
    ),
  ).toBe(false)

  // the scheduler endpoint needs the secret, then runs digests, reminders and feeds
  const anon = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:3100' })
  expect((await anon.get('/api/cron/notify')).status()).toBe(401)
  // a token that only looks like GitHub's is refused
  const fake = 'eyJhbGciOiJSUzI1NiJ9.eyJyZXBvc2l0b3J5Ijoic2FubmRlcjAxL3NzY2hyb25pY2xlIn0.c2ln'
  expect(
    (await anon.get('/api/cron/notify', { headers: { Authorization: 'Bearer ' + fake } })).status(),
  ).toBe(401)
  const run = await anon.get('/api/cron/notify', {
    headers: { Authorization: 'Bearer local-cron-test' },
  })
  expect(run.status()).toBe(200)
  const totals = await run.json()
  expect(totals).toMatchObject({ ok: true })
  expect(totals).toHaveProperty('digests')
  expect(totals.reminders).toBeGreaterThanOrEqual(1)
  expect(totals).toHaveProperty('feeds')

  await call(api, '/api/push', 'DELETE', { endpoint: sub.subscription.endpoint })
  expect((await call(api, '/api/push')).devices.length).toBe(count - 1)
})

test('LMS import: .ics file creates tasks once, updates them, links are checked', async ({
  playwright,
}) => {
  const api = await client(playwright)
  const tag = unique('Quiz')
  const day = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10).replace(/-/g, '')
  const ics = (title, time) =>
    [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      `UID:${tag}@lms`,
      `SUMMARY:${title}`,
      `DTSTART:${day}T${time}00Z`,
      'CATEGORIES:Calculus 2',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
  const first = await call(api, '/api/calendar-feeds/import', 'POST', { ics: ics(tag, '1200') })
  expect(first).toMatchObject({ created: 1, updated: 0 })
  const again = await call(api, '/api/calendar-feeds/import', 'POST', { ics: ics(tag, '1200') })
  expect(again).toMatchObject({ created: 0, updated: 0, skipped: 1 })
  const moved = await call(api, '/api/calendar-feeds/import', 'POST', { ics: ics(tag, '1500') })
  expect(moved).toMatchObject({ created: 0, updated: 1 })

  const tasks = await call(api, '/api/tasks')
  const list = Array.isArray(tasks) ? tasks : tasks.tasks
  const mine = list.filter((x) => x.title.startsWith(tag))
  expect(mine).toHaveLength(1)
  expect(mine[0]).toMatchObject({ source: 'lms', title: `${tag} · Calculus 2` })

  // removing imported tasks keeps the XP already earned for them
  await call(api, `/api/tasks/${mine[0].id}`, 'PATCH', { completed: true, priority: 'high' })
  const xpBefore = (await call(api, '/api/profile')).stats.xp
  const removed = await call(api, '/api/calendar-feeds/import', 'DELETE')
  expect(removed.deleted).toBeGreaterThanOrEqual(1)
  expect(removed.kept_xp).toBeGreaterThanOrEqual(50)
  const left = await call(api, '/api/tasks')
  expect((Array.isArray(left) ? left : left.tasks).some((x) => x.title.startsWith(tag))).toBe(false)
  expect((await call(api, '/api/profile')).stats.xp).toBe(xpBefore)

  await call(api, '/api/calendar-feeds/import', 'POST', { ics: 'hello' }, 422)
  for (const url of [
    'http://example.com/cal.ics',
    'https://127.0.0.1/x.ics',
    'https://localhost/x',
    'ftp://a/b',
  ])
    expect(
      (await api.fetch('/api/calendar-feeds', { method: 'POST', data: { url } })).status(),
    ).toBe(400)
})

test('tasks: plan for tomorrow from the list', async ({ page, playwright }) => {
  const api = await client(playwright)
  const title = unique('Лаба')
  await call(api, '/api/tasks', 'POST', { title }, 201)
  await page.goto('/app/tasks')
  const toggle = page.getByRole('button', { name: 'В план на завтра: ' + title })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await page
    .getByRole('button', { name: /План на завтра/ })
    .first()
    .click()
  await expect(page.getByText(title)).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'В план на завтра: ' + title })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  const tasks = await call(api, '/api/tasks')
  const list = Array.isArray(tasks) ? tasks : tasks.tasks
  expect(list.find((x) => x.title === title).plan_date).toBeTruthy()
})

test('profile and calendar show the new panels', async ({ page }) => {
  await page.goto('/app/profile')
  await expect(page.getByRole('heading', { name: 'Уведомления на телефон' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Включить уведомления' })).toBeVisible()
  await page.goto('/app/calendar')
  await page.getByRole('button', { name: 'Импорт из LMS' }).click()
  await expect(page.getByRole('dialog', { name: 'Импорт из LMS' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Ссылка на календарь' })).toBeVisible()
})
