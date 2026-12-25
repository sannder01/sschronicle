import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deviceName, officeReport, shownState, stillHere } from '../lib/office/format.mjs'
import { findPath, officePlan, walkable } from '../components/office/engine/plan.js'
import { Life } from '../components/office/engine/life.js'

process.env.OFFICE_EVERY = '40'
const { Statuses, actionOf, siteAddress } = await import('../public/office/office-sync.mjs')
const { deliver, remember, statusOf } = await import(
  '../integrations/chronicle-office/hooks/report.mjs'
)

const id = (n) => `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`

test('the site keeps only the allowed fields of a status', () => {
  const report = officeReport({
    prompt: 'SECRET',
    agents: [
      {
        id: id(1),
        ai: 'claude',
        state: 'working',
        action: 'write',
        file: 'SECRET.txt',
        title: 'SECRET',
      },
      { id: id(2), ai: 'SECRET', state: 'working', action: 'SECRET' },
      { id: id(3), ai: 'codex', state: 'waiting', action: 'run' },
      { id: id(4), state: 'gone', note: 'SECRET' },
    ],
  })
  assert.ok(!JSON.stringify(report).includes('SECRET'))
  assert.deepEqual(report, {
    reset: false,
    agents: [
      { id: id(1), ai: 'claude', state: 'working', action: 'write' },
      { id: id(2), ai: 'other', state: 'working', action: null },
      { id: id(3), ai: 'codex', state: 'waiting', action: null },
    ],
    gone: [id(4)],
  })
})

test('a status with a wrong id, state or size is refused', () => {
  for (const agents of [
    undefined,
    {},
    [null],
    [{ id: 'C:/secret/project', state: 'working' }],
    [{ id: 5, state: 'working' }],
    [{ id: id(1), state: 'SECRET' }],
    Array.from({ length: 41 }, (_, n) => ({ id: id(n), state: 'idle' })),
  ])
    assert.throws(() => officeReport({ agents }), { status: 400 })
})

test('device names are short and plain', () => {
  assert.equal(deviceName('  Мой\u202e\n ноутбук '), 'Мой ноутбук')
  for (const bad of ['', '   ', '\u200b', 'x'.repeat(41), 5, null])
    assert.throws(() => deviceName(bad), { status: 400 })
})

test('an agent nobody answers goes to rest after five minutes', () => {
  const now = Date.now()
  assert.equal(shownState('waiting', now - 4 * 60000, now), 'waiting')
  assert.equal(shownState('waiting', now - 6 * 60000, now), 'idle')
  assert.equal(shownState('working', now - 60 * 60000, now), 'working')
})

test('a silent agent leaves, one busy with a long command stays', () => {
  const now = Date.now(),
    ago = (minutes) => new Date(now - minutes * 60000)
  for (const state of ['waiting', 'idle']) {
    assert.equal(stillHere(state, ago(29), now), true)
    assert.equal(stillHere(state, ago(31), now), false)
  }
  assert.equal(stillHere('working', ago(170), now), true)
  assert.equal(stillHere('working', ago(181), now), false)
})

for (const kind of ['wide', 'tall'])
  test(`${kind} office: every chair and sofa can be reached from the door`, () => {
    const plan = officePlan(kind)
    assert.ok(plan.rows.every((row) => row.length === plan.width))
    assert.equal(plan.order.length, plan.seats.length)
    assert.ok(plan.seats.length >= 10)
    for (const place of [...plan.seats, ...plan.rests]) {
      const path = findPath(plan, plan.doors[0], place)
      assert.ok(path?.length, `${place.c},${place.r}`)
      assert.ok(path.slice(0, -1).every(({ c, r }) => walkable(plan, c, r)))
    }
  })

test('people sit where their status says, and a crowd fits', () => {
  const life = new Life(officePlan('wide'))
  const agents = Array.from({ length: 40 }, (_, n) => ({
    id: id(n),
    ai: 'claude',
    state: ['working', 'waiting', 'idle'][n % 3],
    action: null,
  }))
  life.update(agents)
  const people = [...life.people.values()]
  assert.equal(people.length, 40)
  const desks = people.map((person) => person.desk).filter(Boolean)
  assert.equal(new Set(desks).size, desks.length, 'nobody shares a chair')
  assert.equal(desks.length, 16)
  assert.ok(people.every((person) => person.state !== 'idle' || !person.desk))

  // finished: walks to the lounge; closed: walks out and is gone
  life.update([{ ...agents[0], state: 'idle' }])
  assert.ok(life.people.get(id(0)).path.length)
  for (let n = 0; n < 1200; n++) life.tick(0.05)
  assert.deepEqual([...life.people.keys()], [id(0)])

  life.still = true
  life.update([{ ...agents[0], state: 'working' }])
  assert.equal(life.people.get(id(0)).path.length, 0, 'without motion nobody walks')
})

test('the computer relay repeats nothing from the local office but the state', () => {
  const statuses = new Statuses()
  statuses.read({
    type: 'existingAgents',
    agents: [1, 2, 3],
    folderNames: { 1: 'SECRET-project', 2: 'SECRET chat' },
    providers: { 1: 'claude', 2: 'codex', 3: 'claude' },
    sessionStates: { 3: { state: 'dead', host: 'SECRET-host' } },
  })
  statuses.read({ type: 'agentToolStart', id: 1, toolId: 'SECRET', status: 'Editing SECRET.txt' })
  statuses.read({ type: 'agentStatus', id: 2, status: 'waiting' })
  statuses.read({ type: 'agentTurnDone', id: 2, text: 'SECRET answer' })
  statuses.read({ type: 'agentConversationUpdate', id: 1, message: { text: 'SECRET' } })
  statuses.read({ type: 'agentRenamed', id: 1, folderName: 'SECRET' })
  const first = statuses.report()
  assert.ok(!JSON.stringify(first).includes('SECRET'))
  assert.equal(first.reset, true)
  assert.deepEqual(
    first.agents.map(({ ai, state, action }) => [ai, state, action]),
    [
      ['claude', 'working', 'write'],
      ['codex', 'waiting', null],
    ],
  )
  // the site accepts exactly what the relay sends
  assert.equal(officeReport(first).agents.length, 2)

  statuses.accepted(first)
  assert.equal(statuses.report(), null, 'nothing changed, nothing to send')
  statuses.read({ type: 'agentToolStart', id: 1, status: 'Running: rm SECRET' })
  statuses.read({ type: 'agentClosed', id: 2 })
  const second = statuses.report()
  assert.deepEqual(second, {
    agents: [
      { id: first.agents[0].id, ai: 'claude', state: 'working', action: 'run' },
      { id: first.agents[1].id, state: 'gone' },
    ],
  })
  // the office was closed: everybody leaves, and its numbers may be given to others
  statuses.accepted(second)
  statuses.clear()
  assert.deepEqual(statuses.report().agents, [{ id: first.agents[0].id, state: 'gone' }])
})

test('the relay understands the lines of the local office', () => {
  for (const [line, action] of [
    ['Reading a.js', 'read'],
    ['Searching code', 'read'],
    ['Searching the web', 'web'],
    ['Fetching web content', 'web'],
    ['Writing a.js', 'write'],
    ['Using apply_patch', 'write'],
    ['Running: npm test', 'run'],
    ['Running subtask', 'team'],
    ['Subtask: look', 'team'],
    ['Waiting for 2 agents', 'team'],
    ['Waiting for your answer', 'ask'],
    ['Using something', 'think'],
    [undefined, 'think'],
  ])
    assert.equal(actionOf(line), action, line)
})

test('the relay sends the key only over https', () => {
  assert.equal(siteAddress(), 'https://schronicle.vercel.app')
  assert.equal(siteAddress('http://127.0.0.1:3100/x'), 'http://127.0.0.1:3100')
  for (const bad of ['http://schronicle.vercel.app', 'http://127.0.0.1.example.com', 'ftp://a.b'])
    assert.throws(() => siteAddress(bad))
})

test('the cloud plugin looks only at the event and the tool name', async () => {
  const event = (hook_event_name, tool_name) => ({
    session_id: 'SECRET-session',
    transcript_path: '/SECRET',
    cwd: '/SECRET',
    prompt: 'SECRET',
    tool_input: { command: 'SECRET' },
    hook_event_name,
    tool_name,
  })
  assert.deepEqual(statusOf(event('PreToolUse', 'Bash')), { state: 'working', action: 'run' })
  assert.deepEqual(statusOf(event('PreToolUse', 'mcp__SECRET__x')), {
    state: 'working',
    action: 'think',
  })
  assert.deepEqual(statusOf(event('PreToolUse', 'AskUserQuestion')), {
    state: 'waiting',
    action: null,
  })
  assert.equal(statusOf(event('PostToolUse', 'Bash')), null)

  const base = await mkdtemp(join(tmpdir(), 'office-test-')),
    sent = []
  const post = async (report) => {
    sent.push({ at: Date.now(), agent: officeReport(report).agents[0], report })
    return true
  }
  const file = await remember(event('UserPromptSubmit'), base)
  // two senders at once: one of them works
  await Promise.all([deliver(file, post), deliver(file, post)])
  assert.equal(sent.length, 1)
  assert.equal(await remember(event('UserPromptSubmit'), base), null, 'the same again: silence')

  await remember(event('PreToolUse', 'Read'), base)
  await remember(event('Stop'), base)
  await deliver(file, post)
  assert.equal(sent.length, 2, 'only the latest state is sent')
  assert.equal(sent[1].agent.state, 'waiting')
  assert.ok(sent[1].at - sent[0].at >= 39, 'not too often')
  assert.equal(sent[0].agent.id, sent[1].agent.id)

  // the site did not answer: the same event is tried again later
  await remember(event('SessionEnd'), base)
  await deliver(file, async () => false)
  assert.ok(await remember(event('SessionEnd'), base))

  assert.ok(!JSON.stringify(sent).includes('SECRET'))
  for (const name of await readdir(base))
    assert.ok(!(name + (await readFile(join(base, name), 'utf8'))).includes('SECRET'))
})

test('the plugin offered on the page is the one in the repository', async () => {
  const packed = await readFile('public/office/chronicle-office.zip')
  for (const name of ['.claude-plugin/plugin.json', 'hooks/hooks.json', 'hooks/report.mjs'])
    assert.ok(
      packed.includes(await readFile('integrations/chronicle-office/' + name)),
      name + ' changed: run python scripts/office-plugin.py',
    )
})
