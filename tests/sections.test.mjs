import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_SECTIONS,
  SECTIONS,
  SECTION_NAMES,
  access,
  grantSections,
  sectionList,
  sectionsForPath,
  toolAllowed,
} from '../lib/sections.mjs'
import { tools } from '../lib/integrations/chronicle.mjs'
import { timetableTools } from '../lib/integrations/timetable-tools.js'
import { brainTools } from '../lib/integrations/brain-tools.js'
import { isPersonal } from '../lib/brain/format.mjs'
import { pushEndpoint } from '../lib/push.js'

test('personal sections are closed until the user opens them', () => {
  assert.deepEqual(Object.keys(SECTION_NAMES).sort(), [...SECTIONS].sort())
  assert.equal(DEFAULT_SECTIONS.includes('diary') || DEFAULT_SECTIONS.includes('me'), false)
  assert.deepEqual(sectionList(undefined), DEFAULT_SECTIONS)
  assert.deepEqual(sectionList(['notes', 'tasks', 'notes']), ['tasks', 'notes'])
  // the personal folder is a part of Brain
  assert.deepEqual(sectionList(['me']), [])
  for (const bad of ['tasks', null, ['everything'], [1]])
    assert.throws(() => sectionList(bad), { status: 400 })
})

test('older connections keep their sections, the personal folder stays with computers', () => {
  assert.equal(grantSections({ sections: null, can_sync: false }).includes('me'), false)
  assert.equal(grantSections({ sections: null, can_sync: false }).includes('diary'), true)
  assert.deepEqual(grantSections({ sections: null, can_sync: true }), SECTIONS)
  assert.deepEqual(grantSections({ sections: ['tasks', 'gone'], can_sync: true }), ['tasks'])
  assert.deepEqual(grantSections({ sections: [], can_sync: true }), [])
})

test('a path or a tool nobody described needs every section', () => {
  assert.deepEqual(sectionsForPath('/api/tasks/12'), ['tasks'])
  assert.deepEqual(sectionsForPath('/api/folders/links/1'), ['tasks'])
  assert.deepEqual(sectionsForPath('/api/profile'), [])
  assert.deepEqual(sectionsForPath('/api/brain/files'), ['brain'])
  assert.deepEqual(sectionsForPath('/api/profile/export'), SECTIONS)
  assert.deepEqual(sectionsForPath('/api/tasksomething'), SECTIONS)
  assert.deepEqual(sectionsForPath('/api/new-section'), SECTIONS)
  const all = access().may,
    none = access([]).may
  for (const { name } of [...tools, ...timetableTools, ...brainTools]) {
    if (['get_connection', 'link_account'].includes(name)) continue
    assert.equal(toolAllowed(name, all), true, name)
    assert.equal(toolAllowed(name, none), false, name)
  }
  assert.equal(toolAllowed('new_tool', all), false)
  assert.throws(() => access(['tasks']).need('diary'), { status: 403, code: 'SECTION_CLOSED' })
})

test('the personal folder is recognised in any letter case', () => {
  for (const path of ['me/about.md', 'Me/about.md', 'ME/a/b.md', ' me/a.md'])
    assert.equal(isPersonal(path), true, path)
  for (const path of ['me.md', 'team.md', 'home/me/a.md', 'men/a.md', undefined])
    assert.equal(isPersonal(path), false, String(path))
})

test('notifications go only to real push services', () => {
  for (const url of [
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com/wp/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
  ])
    assert.equal(pushEndpoint(url), true, url)
  for (const url of [
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com:8443/a',
    'https://user@fcm.googleapis.com/a',
    'https://fcm.googleapis.com.evil.example/a',
    'https://evil.example/fcm.googleapis.com',
    'https://evilpush.apple.com/a',
    'https://notify.windows.com.evil.example/a',
    'https://169.254.169.254/a',
    'https://localhost/a',
    'text',
    undefined,
  ])
    assert.equal(pushEndpoint(url), false, String(url))
})
