#!/usr/bin/env node
// Keeps ~/.claude/CLAUDE.md in sync with the Chronicle note "CLAUDE.md", and the folder
// ~/.claude/brain with Chronicle -> Brain, without spending Claude tokens.
//   push     PostToolUse hook (Edit|Write|MultiEdit): uploads the file after Claude edits it
//   start    SessionStart hook: uploads edits that did not get out and pulls newer copies
//   resolve  after a CLAUDE.md conflict was merged by hand: uploads the local file over the site's
//   resolve-brain <path>  the same for one file of the brain folder
// Works on Windows and Linux (node 18+). The key comes from ~/.claude/chronicle.key or CHRONICLE_KEY.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { homedir, hostname } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = process.env.CHRONICLE_DIR || join(homedir(), '.claude')
const FILE = join(DIR, 'CLAUDE.md')
const STATE = join(DIR, 'chronicle-sync.json')
const KEY_FILE = join(DIR, 'chronicle.key')
const SITE_COPY = join(DIR, 'CLAUDE.chronicle.md')
const BRAIN = join(DIR, 'brain')
const BRAIN_STATE = join(DIR, 'chronicle-brain.json')
const BRAIN_CONFLICTS = join(DIR, 'brain-conflicts')
const TEAM_FILE = 'team.md'
const URL = process.env.CHRONICLE_MCP_URL || 'https://schronicle.vercel.app/api/mcp'
const MARKER = /^<!-- chronicle-sync: v=(\d+) -->\r?\n/
const SELF = fileURLToPath(import.meta.url)
const mode = process.argv[2] || 'start'

class Fail extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

const sha = (s) => createHash('sha256').update(s).digest('hex')
const same = (a, b) =>
  process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
const saveState = (s) => writeFileSync(STATE, JSON.stringify(s, null, 2) + '\n')
const tell = (systemMessage) => console.log(JSON.stringify({ systemMessage }))

function readKey() {
  const raw =
    process.env.CHRONICLE_KEY || (existsSync(KEY_FILE) ? readFileSync(KEY_FILE, 'utf8') : '')
  return raw.match(/ck_[A-Za-z0-9_-]{20,}/)?.[0] ?? null
}

async function call(key, name, args) {
  let res
  try {
    res = await fetch(URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new Fail('OFFLINE', 'Chronicle недоступен')
  }
  if (res.status === 401) throw new Fail('AUTH', 'ключ Chronicle не подходит или истёк')
  const body = await res.json().catch(() => null)
  if (!res.ok || !body) throw new Fail('HTTP', `Chronicle ответил ${res.status}`)
  if (body.error) throw new Fail('RPC', body.error.message)
  const result = body.result
  if (result?.isError) {
    const text = result.content?.[0]?.text || 'ошибка'
    throw new Fail(text.split(':')[0], text)
  }
  return result.structuredContent
}

async function sync() {
  const raw = readFileSync(FILE, 'utf8')
  const body = raw.replace(MARKER, '')
  const hash = sha(body)

  let state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : null
  const fresh = !state
  if (!state) {
    // first run: trust the old marker line, if there is one, as the version this file matches
    const m = raw.match(MARKER)
    state = { note_id: null, version: m ? Number(m[1]) : 0, hash: m ? hash : null }
  }

  const key = readKey()
  if (!key) throw new Fail('NOKEY', `нет ключа Chronicle, положи его в ${KEY_FILE}`)

  const site = await call(key, 'sync_claude_md', { known_version: state.version })
  if (!site.exists) throw new Fail('NONOTE', 'на сайте нет заметки CLAUDE.md')

  const localChanged = hash !== state.hash
  const siteChanged = site.version !== state.version

  const push = async (baseVersion) => {
    const note = await call(key, 'update_note', {
      id: site.note_id,
      version: baseVersion,
      content: body,
    })
    saveState({ note_id: site.note_id, version: note.version, hash })
    return note.version
  }

  if (mode === 'resolve') {
    const v = await push(site.version)
    return `Chronicle: CLAUDE.md залит поверх версии с сайта (v${v})`
  }

  if (!localChanged && !siteChanged) {
    if (fresh || raw !== body) saveState({ note_id: site.note_id, version: site.version, hash })
    if (raw !== body) writeFileSync(FILE, body)
    return null
  }

  if (!localChanged && siteChanged && !site.conflict) {
    writeFileSync(FILE, site.content)
    saveState({ note_id: site.note_id, version: site.version, hash: sha(site.content) })
    return `Chronicle: подтянул новую версию CLAUDE.md (v${site.version})`
  }

  if (localChanged && !siteChanged) {
    const v = await push(site.version)
    return `Chronicle: CLAUDE.md залит (v${v})`
  }

  if (site.content === body) {
    saveState({ note_id: site.note_id, version: site.version, hash })
    return null
  }

  writeFileSync(SITE_COPY, site.content ?? '')
  throw new Fail(
    'CONFLICT',
    `CLAUDE.md изменён и здесь, и на сайте (там v${site.version}). Копия с сайта: ${SITE_COPY}. ` +
      `Спроси пользователя, какую оставить, или объедини их в ${FILE}, потом запусти: node "${SELF}" resolve`,
  )
}

// ---------- the brain folder ----------

async function rest(key, method, path, body) {
  let res
  try {
    res = await fetch(URL.replace(/\/api\/mcp$/, '') + path, {
      method,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new Fail('OFFLINE', 'Chronicle недоступен')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok || !data)
    throw new Fail(data?.code || 'HTTP', data?.error || `Chronicle ответил ${res.status}`)
  return data
}

// The same rules as lib/brain/format.mjs on the site. Checked here too: these paths come from
// the network and are written to disk.
function safePath(path) {
  if (typeof path !== 'string' || path.length > 160 || !/\.(md|txt|json)$/.test(path)) return false
  const parts = path.split('/')
  return (
    parts.length <= 4 &&
    parts.every(
      (part) =>
        /^[\p{L}\p{N}_][\p{L}\p{N} _.-]*$/u.test(part) &&
        !/[ .]$/.test(part) &&
        !/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(part.split('.')[0]),
    )
  )
}
const SECRET =
  /\b(ck_|ca_|sk-|ghp_|gho_|github_pat_|AIza|xox[bp]-)[A-Za-z0-9_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/
const normal = (text) => text.replace(/\r\n?/g, '\n')

function localFiles(dir = BRAIN, found = new Map(), skipped = []) {
  if (existsSync(dir))
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      // symlinks are neither: they are left alone
      if (entry.isDirectory()) localFiles(full, found, skipped)
      else if (entry.isFile()) {
        const path = relative(BRAIN, full).replaceAll('\\', '/').normalize('NFC')
        if (!safePath(path)) {
          skipped.push(path)
          continue
        }
        found.set(path, normal(readFileSync(full, 'utf8')))
      }
    }
  return { found, skipped }
}

function writeLocal(root, path, content) {
  const target = join(root, path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content)
}

/** `take` is a path whose local copy wins over the site (resolve-brain). */
async function syncBrain(take = null) {
  const key = readKey()
  if (!key) return null // the CLAUDE.md part has already said so
  const device = hostname().slice(0, 60) || 'computer'
  const { found: local, skipped } = localFiles()
  let state = existsSync(BRAIN_STATE) ? JSON.parse(readFileSync(BRAIN_STATE, 'utf8')) : {}
  // An empty folder means it was lost, not that every file was deleted on purpose.
  if (!local.size) state = {}

  const changed = (path) =>
    path !== TEAM_FILE &&
    (local.has(path) ? sha(local.get(path)) : null) !== (state[path]?.hash ?? null)
  const known = {}
  for (const [path, entry] of Object.entries(state)) known[path] = entry.version
  // team.md is made on the site: any local edit is replaced by asking for it again
  if (local.has(TEAM_FILE) && sha(local.get(TEAM_FILE)) !== state[TEAM_FILE]?.hash)
    delete known[TEAM_FILE]

  const site = await rest(key, 'POST', '/api/brain/sync', { device, agent: 'claude', known })
  const pulled = [],
    pushed = [],
    problems = [],
    conflicts = new Set()

  for (const file of site.files) {
    if (!safePath(file.path)) continue
    const { path } = file
    const mine = local.get(path)
    const entry = {
      id: file.id,
      version: file.version,
      hash: file.deleted ? null : sha(file.content),
    }
    if (changed(path) && mine !== undefined && mine !== file.content) {
      if (file.deleted || take === path) {
        // edited here, deleted there (or resolved by hand): the edit is kept and goes up below
        state[path] = entry
        continue
      }
      conflicts.add(path)
      writeLocal(BRAIN_CONFLICTS, path, file.content)
      continue
    }
    if (file.deleted) {
      if (mine !== undefined) {
        rmSync(join(BRAIN, path), { force: true })
        local.delete(path)
        pulled.push(path)
      }
    } else if (mine !== file.content) {
      writeLocal(BRAIN, path, file.content)
      local.set(path, file.content)
      pulled.push(path)
    }
    state[path] = entry
  }

  for (const path of new Set([...local.keys(), ...Object.keys(state)])) {
    if (conflicts.has(path) || !changed(path)) continue
    const entry = state[path]
    try {
      if (!local.has(path)) {
        const gone = await rest(
          key,
          'DELETE',
          `/api/brain/files/${entry.id}?version=${entry.version}`,
        )
        state[path] = { ...entry, version: gone.version, hash: null }
      } else {
        const content = local.get(path)
        if (SECRET.test(content)) {
          problems.push(`${path}: похоже на ключ или пароль, не залит`)
          continue
        }
        const saved = await rest(key, 'PUT', '/api/brain/files', {
          path,
          content,
          base_version: entry?.version ?? 0,
          device,
        })
        state[path] = { id: saved.id, version: saved.version, hash: sha(content) }
        rmSync(join(BRAIN_CONFLICTS, path), { force: true })
      }
      pushed.push(path)
    } catch (error) {
      if (!(error instanceof Fail)) throw error
      problems.push(`${path}: ${error.message}`)
    }
  }
  writeFileSync(BRAIN_STATE, JSON.stringify(state, null, 2) + '\n')

  for (const path of skipped) problems.push(`${path}: такое имя не синхронизируется`)
  const parts = []
  if (pulled.length) parts.push(`подтянул ${pulled.join(', ')}`)
  if (pushed.length) parts.push(`залил ${pushed.join(', ')}`)
  if (problems.length) parts.push(problems.join('; '))
  return {
    message: parts.length ? `Мозг: ${parts.join('; ')}` : null,
    conflict: conflicts.size
      ? `Мозг: изменены и здесь, и на сайте: ${[...conflicts].join(', ')}. Копии с сайта: ${BRAIN_CONFLICTS}. ` +
        `Спроси пользователя, какую оставить, или объедини их в ${BRAIN}, потом запусти: node "${SELF}" resolve-brain <файл>`
      : null,
  }
}

async function main() {
  const quiet = async (work, name) => {
    const later = mode === 'push' ? ', залью при следующем запуске' : ''
    try {
      return await work()
    } catch (error) {
      if (!(error instanceof Fail)) throw error
      if (error.code === 'CONFLICT') return { conflict: error.message }
      return { message: `Chronicle: ${name} не синхронизирован: ${error.message}${later}` }
    }
  }
  let claude = mode === 'start' || mode === 'resolve'
  let brain = mode === 'start' || mode === 'resolve-brain'
  if (mode === 'push') {
    let input = {}
    try {
      input = JSON.parse(readFileSync(0, 'utf8') || '{}')
    } catch {}
    const path = input.tool_input?.file_path || input.tool_response?.filePath
    if (!path) return
    claude = same(resolve(path), FILE)
    brain = same(resolve(path).slice(0, BRAIN.length + 1), join(BRAIN, 'x').slice(0, -1))
  }
  const results = await Promise.all([
    claude ? quiet(async () => ({ message: await sync() }), 'CLAUDE.md') : null,
    brain ? quiet(() => syncBrain(process.argv[3]), 'Мозг') : null,
  ])
  const messages = results.map((r) => r?.message).filter(Boolean)
  const conflicts = results.map((r) => r?.conflict).filter(Boolean)
  if (conflicts.length && mode === 'push') {
    process.stderr.write([...messages, ...conflicts].join('\n') + '\n')
    process.exitCode = 2
    return
  }
  const text = [...messages, ...conflicts].join('\n')
  if (!text) return
  console.log(
    JSON.stringify({
      systemMessage: text,
      ...(conflicts.length
        ? {
            hookSpecificOutput: {
              hookEventName: 'SessionStart',
              additionalContext: conflicts.join('\n'),
            },
          }
        : {}),
    }),
  )
}

main()
