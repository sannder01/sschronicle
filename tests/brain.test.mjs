import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_TEAM,
  brainContent,
  brainPath,
  teamDocument,
  teamMarkdown,
} from '../lib/brain/format.mjs'

test('brain paths stay inside the folder and are valid on Windows', () => {
  for (const good of ['team.md', 'web/libraries.md', 'Учёба/план 1.txt', 'a/b/c/d.json'])
    assert.equal(brainPath(good), good)
  for (const bad of [
    '',
    '../CLAUDE.md',
    'a/../b.md',
    '/etc/a.md',
    'C:/a.md',
    'a\\b.md',
    '.hidden.md',
    'a/.git/b.md',
    'run.js',
    'con.md',
    'nul/a.md',
    'a//b.md',
    'dir /a.md',
    'a/b/c/d/e.md',
    'x'.repeat(170) + '.md',
    5,
  ])
    assert.throws(() => brainPath(bad), { status: 400 }, String(bad))
})

test('content is limited and keeps one kind of line break', () => {
  assert.equal(brainContent('a\r\nb\rc'), 'a\nb\nc')
  assert.throws(() => brainContent('x'.repeat(100001)), { status: 400 })
  assert.throws(() => brainContent('a\0'), { status: 400 })
})

test('the team is validated and becomes readable text', () => {
  const team = teamDocument(DEFAULT_TEAM)
  assert.deepEqual(team, DEFAULT_TEAM)
  const text = teamMarkdown(team)
  assert.match(text, /\*\*Бэкенд \(Codex\)\*\* \[на паузе\]: Сервер/)
  assert.match(text, /Дизайн \(Claude\) → Ресёрч \(Gemini\): что найти/)
  const [first] = DEFAULT_TEAM.agents
  for (const bad of [
    null,
    { agents: [], links: [{ from: 'a', to: 'b' }] },
    { agents: [first, first], links: [] },
    { agents: [{ ...first, app: 'constructor' }], links: [] },
    { agents: [{ ...first, x: NaN }], links: [] },
    { agents: [{ ...first, name: ' ' }], links: [] },
    { agents: [first], links: [{ from: 'me', to: 'me' }] },
  ])
    assert.throws(() => teamDocument(bad), { status: 400 })
})
