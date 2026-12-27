import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PLACES } from '../world/data/places.js'
import { safeOrigin, safeVersionTarget, versionTarget } from '../lib/version-switch.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else if (/\.(js|mjs|css)$/.test(name)) out.push(full)
  }
  return out
}

test('world code never imports old components or old app pages', () => {
  const roots = [
    join(ROOT, 'world'),
    join(ROOT, 'app', 'world'),
    join(ROOT, 'app', 'world-demo'),
    join(ROOT, 'app', 'world-auth'),
    join(ROOT, 'app', 'world-lab'),
    join(ROOT, 'app', 'world-oauth'),
  ]
  const importRe = /(?:import|from)\s+['"]([^'"]+)['"]/g
  const bad = []
  for (const dir of roots) {
    for (const file of walk(dir)) {
      if (!file.endsWith('.js') && !file.endsWith('.mjs')) continue
      const src = readFileSync(file, 'utf8')
      for (const m of src.matchAll(importRe)) {
        const spec = m[1]
        if (
          spec.startsWith('@/components/') ||
          spec.startsWith('@/app/') ||
          /(^|\/)components\//.test(spec)
        ) {
          bad.push(`${relative(ROOT, file)} -> ${spec}`)
        }
      }
    }
  }
  assert.deepEqual(bad, [], `Forbidden imports from old app/components: ${bad.join(', ')}`)
})

test('world never silences animations via prefers-reduced-motion', () => {
  const offenders = []
  for (const file of walk(join(ROOT, 'world'))) {
    const src = readFileSync(file, 'utf8')
    if (src.includes('prefers-reduced-motion')) offenders.push(relative(ROOT, file))
  }
  assert.deepEqual(offenders, [], `Found prefers-reduced-motion in: ${offenders.join(', ')}`)
})

test('every place in PLACES is registered in World.js', () => {
  const worldSrc = readFileSync(join(ROOT, 'world', 'ui', 'World.js'), 'utf8')
  assert.equal(PLACES.length, 17)
  for (const place of PLACES) {
    assert.match(
      worldSrc,
      new RegExp(`\\b${place.key}:\\s*lazy\\(`),
      `Missing room registration for ${place.key} in world/ui/World.js`,
    )
  }
})

test('while the new world is closed everybody gets the classic site', () => {
  for (const choice of [undefined, 'world', 'classic']) {
    for (const path of ['/', '/app', '/app/tasks', '/auth', '/lab', '/lab/my-exp', '/oauth/authorize'])
      assert.equal(versionTarget(path, choice, false), null)
    for (const path of ['/world', '/world/tasks', '/world-demo', '/world-demo/diary', '/world-auth', '/world-lab/x', '/world-oauth/authorize', '/matter-demo'])
      assert.equal(versionTarget(path, choice, false), '/world-soon')
  }
  assert.equal(versionTarget('/world-soon', undefined, false), null)
  assert.equal(versionTarget('/worldwide', undefined, false), null)
})

test('the open world is the default and the cookie returns the classic site', () => {
  assert.equal(versionTarget('/app/tasks', undefined, true), '/world/tasks')
  assert.equal(versionTarget('/auth', 'world', true), '/world-auth')
  assert.equal(versionTarget('/lab/my-exp', 'world', true), '/world-lab/my-exp')
  assert.equal(versionTarget('/oauth/authorize', undefined, true), '/world-oauth/authorize')
  assert.equal(versionTarget('/app/tasks', 'classic', true), null)
  assert.equal(versionTarget('/world-demo', undefined, true), null)
})

test('version switch blocks open redirects, loops, and malformed proxy headers', () => {
  assert.equal(safeVersionTarget('/app/tasks?a=1'), '/app/tasks?a=1')
  assert.equal(safeVersionTarget('/lab/my-exp'), '/lab/my-exp')
  assert.equal(safeVersionTarget('//evil.example/phish'), '/app')
  assert.equal(safeVersionTarget('https://evil.example'), '/app')
  assert.equal(safeVersionTarget('/\\evil.example'), '/app')
  assert.equal(safeVersionTarget('/app\r\nSet-Cookie: x=1'), '/app')
  assert.equal(safeVersionTarget('/api/version?to=classic'), '/app')
  assert.equal(safeVersionTarget(''), '/app')

  const makeReq = (url, headers = {}) => ({
    url,
    headers: new Headers(headers),
  })
  assert.deepEqual(
    safeOrigin(makeReq('http://localhost:3200/api/version', { host: '127.0.0.1:3200' })),
    { proto: 'http', origin: 'http://127.0.0.1:3200' },
  )
  assert.deepEqual(
    safeOrigin(
      makeReq('http://internal/api/version', {
        'x-forwarded-proto': 'https, http',
        'x-forwarded-host': 'schronicle.vercel.app, internal',
      }),
    ),
    { proto: 'https', origin: 'https://schronicle.vercel.app' },
  )
  assert.deepEqual(
    safeOrigin(
      makeReq('http://localhost:3200/api/version', {
        'x-forwarded-proto': 'javascript',
        'x-forwarded-host': 'evil.example/foo@bar',
      }),
    ),
    { proto: 'http', origin: 'http://localhost:3200' },
  )
})
