import { test, expect } from '@playwright/test'
import { baseURL, client, call, unique } from './helpers'

test('experiments: ownership, versions, publishing, public feed and hub', async ({
  playwright,
}) => {
  const a = await client(playwright, 'a'),
    b = await client(playwright, 'b'),
    anon = await playwright.request.newContext({ baseURL })
  const doc = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'First idea.' }] },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Second ' },
          { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
        ],
      },
    ],
  }
  const tag = unique('demo')
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, '')
    .slice(0, 30)
  let item = await call(
    a,
    '/api/experiments',
    'POST',
    { title: unique('Experiment'), summary: 'A lead', tags: ['#' + tag], document: doc },
    201,
  )
  expect(item.status).toBe('draft')
  expect(item.tags).toEqual([tag])
  expect(item.excerpt).toBe('First idea. Second bold')

  // another account cannot see, change or delete it
  for (const response of [
    await b.get(`/api/experiments/${item.id}`),
    await b.patch(`/api/experiments/${item.id}`, { data: { version: 1, title: 'foreign' } }),
    await b.delete(`/api/experiments/${item.id}`),
  ])
    expect(response.status()).toBe(404)

  // publishing needs a title
  const empty = await a.patch(`/api/experiments/${item.id}`, {
    data: { version: item.version, title: '   ', status: 'published' },
  })
  expect(empty.status()).toBe(400)
  expect((await empty.json()).code).toBe('EMPTY_EXPERIMENT')

  const firstVersion = item.version
  item = await call(a, `/api/experiments/${item.id}`, 'PATCH', {
    version: firstVersion,
    status: 'published',
  })
  expect(item.slug).toMatch(/^[a-z0-9-]+-[a-z0-9]{6}$/)
  expect(item.published_at).toBeTruthy()

  const stale = await a.patch(`/api/experiments/${item.id}`, {
    data: { version: firstVersion, title: 'stale' },
  })
  expect(stale.status()).toBe(409)
  expect((await stale.json()).current.version).toBe(item.version)

  // public page, feed and tags work without cookies and expose nothing private
  const pub = await call(anon, `/api/lab/${item.slug}`)
  expect(pub.title).toBe(item.title)
  for (const key of ['id', 'user_id', 'email', 'status', 'version'])
    expect(pub).not.toHaveProperty(key)
  const feed = await call(anon, `/api/lab?tag=${encodeURIComponent(tag.toUpperCase())}`)
  expect(feed.items.map((entry) => entry.slug)).toContain(item.slug)
  expect((await call(anon, '/api/lab/tags')).map((entry) => entry.tag)).toContain(tag)

  expect((await call(a, '/api/experiments?status=published')).map((x) => x.id)).toContain(item.id)
  expect((await a.get('/api/experiments?status=bogus')).status()).toBe(400)

  // unpublishing hides it but keeps the same link for later
  const slug = item.slug
  item = await call(a, `/api/experiments/${item.id}`, 'PATCH', {
    version: item.version,
    status: 'draft',
  })
  expect(item.slug).toBe(slug)
  expect((await anon.get(`/api/lab/${slug}`)).status()).toBe(404)

  // the home screen summary: every section is computed, none failed
  const hub = await call(a, '/api/hub')
  for (const key of [
    'tasks',
    'habits',
    'challenges',
    'schedule',
    'learning',
    'notes',
    'diary',
    'experiments',
  ])
    expect(hub[key], key).not.toBeNull()
  expect(hub.experiments.drafts).toBeGreaterThan(0)

  expect((await a.delete(`/api/experiments/${item.id}`)).status()).toBe(204)
  expect((await a.get(`/api/experiments/${item.id}`)).status()).toBe(404)
  await a.dispose()
  await b.dispose()
  await anon.dispose()
})
