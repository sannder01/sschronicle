import test from 'node:test'
import assert from 'node:assert/strict'
import { execute, validate, tools, linkCodeHash } from '../lib/integrations/chronicle.mjs'
const user = { id: 'owner-a', email: 'owner@example.com', settings: { timezone: 'Asia/Almaty' } }
function mock(handler) {
  const calls = []
  const db = {
    async unsafe(sql, params) {
      calls.push({ sql, params })
      if (sql.startsWith('SELECT u.id')) return [user]
      return handler(sql, params)
    },
    async begin(fn) {
      return fn(db)
    },
  }
  return { db, calls }
}
test('closed schemas forbid identity injection and unknown fields', () => {
  for (const t of tools) assert.equal(t.inputSchema.additionalProperties, false)
  assert.throws(() => validate('list_tasks', { email: 'other@example.com' }))
  assert.throws(() => validate('create_task', { title: 'test', folder_id: '1' }))
  assert.throws(() => validate('create_task', { title: 'test', due_date: '2026-02-30' }))
  assert.throws(() => validate('delete_task', { id: 1 }))
})
test('missing verified identity never queries database', async () => {
  let used = false
  await assert.rejects(
    execute(
      {
        unsafe() {
          used = true
        },
      },
      'list_tasks',
      {},
      null,
    ),
    /Verified/,
  )
  assert.equal(used, false)
})
test('unmatched account fails closed', async () => {
  const db = { unsafe: async () => [] }
  assert.equal((await execute(db, 'get_connection', {}, 'missing@example.com')).connected, false)
  await assert.rejects(execute(db, 'list_tasks', {}, 'missing@example.com'), /Link this ChatGPT/)
})
test('list is bounded and filters records by owner', async () => {
  const { db, calls } = mock(() => [])
  await execute(db, 'list_tasks', { limit: 2, query: "x' OR true --" }, user.email)
  const call = calls.at(-1)
  assert.match(call.sql, /user_id=\$1/)
  assert.equal(call.params[0], user.id)
  assert.equal(call.params.at(-2), 3)
  assert.ok(!call.sql.includes('OR true'))
})
test('foreign folder blocks task creation', async () => {
  const { db, calls } = mock(() => [])
  await assert.rejects(
    execute(db, 'create_task', { title: 'test', folder_id: 5 }, user.email),
    /Folder not found/,
  )
  assert.equal(
    calls.some((c) => c.sql.startsWith('INSERT')),
    false,
  )
  assert.deepEqual(calls.at(-1).params, [5, user.id, 'task'])
})
test('task conflict blocks stale writes', async () => {
  const { db, calls } = mock(() => [{ id: 1, updated_at: new Date('2026-11-04T00:01:00Z') }])
  await assert.rejects(
    execute(
      db,
      'update_task',
      { id: 1, title: 'new', expected_updated_at: '2026-11-04T00:00:00Z' },
      user.email,
    ),
    /changed/,
  )
  assert.equal(
    calls.some((c) => c.sql.startsWith('UPDATE')),
    false,
  )
})
test('task completion keeps status consistent', async () => {
  const { db, calls } = mock((sql) =>
    sql.startsWith('SELECT *')
      ? [{ id: 1, updated_at: new Date('2026-11-04T00:00:00Z') }]
      : [{ id: 1 }],
  )
  await execute(
    db,
    'update_task',
    { id: 1, completed: true, expected_updated_at: '2026-11-04T00:00:00Z' },
    user.email,
  )
  assert.match(calls.at(-1).sql, /status=/)
  assert.ok(calls.at(-1).params.includes('done'))
  assert.equal(calls.at(-1).params.at(-1), user.id)
})
test('metadata edit preserves rich document and requires current version', async () => {
  const { db, calls } = mock((sql) =>
    sql.startsWith('SELECT *')
      ? [{ id: 1, version: 3, document: { rich: true } }]
      : [{ id: 1, version: 4 }],
  )
  await execute(db, 'update_note', { id: 1, version: 3, pinned: true }, user.email)
  assert.ok(!calls.at(-1).sql.includes('document='))
  assert.match(calls.at(-1).sql, /version=version\+1/)
  await assert.rejects(
    execute(db, 'update_note', { id: 1, version: 2, title: 'new' }, user.email),
    /changed/,
  )
})
test('created plain text notes contain valid editor document', async () => {
  const { db, calls } = mock(() => [{ id: 1 }])
  await execute(db, 'create_note', { title: 'test', content: 'one\ntwo' }, user.email)
  const doc = JSON.parse(calls.at(-1).params[3])
  assert.equal(doc.type, 'doc')
  assert.equal(doc.content[1].content[0].text, 'two')
})
test('sync_claude_md sends content only when the version differs', async () => {
  const note = { id: 7, version: 4, content: '# rules', updated_at: new Date() }
  const { db, calls } = mock(() => [note])
  const same = await execute(db, 'sync_claude_md', { known_version: 4 }, user.email)
  assert.deepEqual(same, { exists: true, note_id: 7, version: 4, changed: false })
  assert.deepEqual(calls.at(-1).params, [user.id, 'CLAUDE.md'])
  const newer = await execute(db, 'sync_claude_md', { known_version: 2 }, user.email)
  assert.equal(newer.content, '# rules')
  assert.equal(newer.conflict, undefined)
  const recreated = await execute(db, 'sync_claude_md', { known_version: 9 }, user.email)
  assert.equal(recreated.conflict, true)
  const empty = await execute(mock(() => []).db, 'sync_claude_md', { known_version: 0 }, user.email)
  assert.equal(empty.exists, false)
  assert.throws(() => validate('sync_claude_md', { known_version: -1 }))
})
test('access requires an explicit link, not just a matching user email', async () => {
  const { db, calls } = mock(() => [])
  await execute(db, 'list_tasks', {}, user.email)
  assert.match(calls[0].sql, /FROM chatgpt_links/)
})
test('link codes are normalized before hashing', () => {
  assert.equal(linkCodeHash('abcde-fghjk'), linkCodeHash('ABCDEFGHJK'))
  assert.notEqual(linkCodeHash('ABCDEFGHJK'), linkCodeHash('ABCDEFGHJM'))
})
test('expired link code is rejected without creating a link', async () => {
  const { db, calls } = mock(() => [])
  await assert.rejects(execute(db, 'link_account', { code: 'ABCDE-FGHJK' }, user.email), /expired/)
  assert.equal(
    calls.some((c) => c.sql.startsWith('INSERT')),
    false,
  )
})
test('unchanged deadline keeps reminder flags', async () => {
  const { db, calls } = mock((sql) =>
    sql.startsWith('SELECT *')
      ? [
          {
            id: 1,
            due_date: '2026-11-20',
            due_time: '10:00',
            updated_at: new Date('2026-11-04T00:00:00Z'),
          },
        ]
      : [{ id: 1 }],
  )
  await execute(
    db,
    'update_task',
    { id: 1, due_date: '2026-11-20', title: 'x', expected_updated_at: '2026-11-04T00:00:00Z' },
    user.email,
  )
  assert.ok(!calls.at(-1).sql.includes('notified_1h'))
  await execute(
    db,
    'update_task',
    { id: 1, due_date: '2026-11-21', expected_updated_at: '2026-11-04T00:00:00Z' },
    user.email,
  )
  assert.ok(calls.at(-1).sql.includes('notified_1h'))
})
test('CLAUDE.md is changed only by a connection that may do it', async () => {
  const saved = { id: 7, version: 3, title: 'CLAUDE.md', document: {} }
  const { db, calls } = mock((sql) => (sql.startsWith('SELECT *') ? [saved] : [saved]))
  const refused = [
    ['create_note', { title: 'CLAUDE.md', content: 'x' }],
    ['create_note', { title: ' claude.md ', content: 'x' }],
    ['update_note', { id: 7, version: 3, content: 'x' }],
    ['update_note', { id: 7, version: 3, title: 'Renamed' }],
    ['update_note', { id: 7, version: 3, deleted: true }],
  ]
  for (const [name, args] of refused)
    await assert.rejects(execute(db, name, args, user.email), { code: 'SYNC_NOT_ALLOWED' })
  assert.ok(!calls.some(({ sql }) => /^(INSERT|UPDATE)/.test(sql)))
  await execute(db, 'update_note', { id: 7, version: 3, content: 'x' }, user.email, {
    canSync: true,
  })
  assert.match(calls.at(-1).sql, /^UPDATE notes/)
  // another note cannot be renamed into it either
  const other = mock(() => [{ id: 8, version: 1, title: 'Ideas', document: {} }]).db
  await assert.rejects(
    execute(other, 'update_note', { id: 8, version: 1, title: 'CLAUDE.md' }, user.email),
    { code: 'SYNC_NOT_ALLOWED' },
  )
  await execute(other, 'update_note', { id: 8, version: 1, title: 'Plans' }, user.email)
})
