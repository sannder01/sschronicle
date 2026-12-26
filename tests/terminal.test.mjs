import test from 'node:test'
import assert from 'node:assert/strict'
import { parse, cwdFor, findSite } from '../components/terminal/line.js'
import { DEFAULT_STYLE, STYLE_KEYS, styleOf } from '../components/styles.js'
import { defaultSettings } from '../lib/profile.js'

test('the command line splits words and keeps quoted phrases together', () => {
  assert.deepEqual(parse('tasks add купить хлеб'), ['tasks', 'add', 'купить', 'хлеб'])
  assert.deepEqual(parse('notes new "план на неделю"'), ['notes', 'new', 'план на неделю'])
  assert.deepEqual(parse('   '), [])
})

test('the prompt shows the route as a home-relative path', () => {
  assert.equal(cwdFor('/app'), '~')
  assert.equal(cwdFor('/app/tasks'), '~/tasks')
  assert.equal(cwdFor('/app/learning/maps/3'), '~/learning/maps/3')
})

test('cd finds a space by key, Russian or English name, and goes home on ~ or ..', () => {
  assert.equal(findSite('tasks').href, '/app/tasks')
  assert.equal(findSite('Заметки').key, 'notes')
  assert.equal(findSite('habits/').key, 'habits')
  assert.equal(findSite('~').key, 'home')
  assert.equal(findSite('..').key, 'home')
  assert.equal(findSite('nowhere'), undefined)
})

test('unknown interface styles fall back to the default one', () => {
  assert.deepEqual(STYLE_KEYS, ['vivid', 'soft', 'plain', 'terminal'])
  assert.equal(styleOf('terminal'), 'terminal')
  assert.equal(styleOf('matter'), 'soft')
  assert.equal(styleOf('neon'), 'soft')
  assert.equal(styleOf(undefined), 'soft')
  assert.equal(defaultSettings.style, DEFAULT_STYLE)
})
