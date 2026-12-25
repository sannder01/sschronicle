// A hook of the Chronicle Office plugin. Claude Code runs it on events of a session and passes the
// event as JSON. Only the event's name and the tool's name are looked at; the prompt, the command
// and the file names are neither stored nor sent.
//
// Works only in Claude's cloud: on a computer the agents are reported by office-sync.mjs.
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SITE = 'https://schronicle.vercel.app'
const EVERY = Number(process.env.OFFICE_EVERY) || 30000
const LOCK_LIFE = EVERY * 3

const TOOLS = [
  [/^(Read|Grep|Glob|LS|NotebookRead|LSP)$/, 'read'],
  [/^(Edit|Write|MultiEdit|NotebookEdit)$/, 'write'],
  [/^(Bash|BashOutput|PowerShell|Monitor)$/, 'run'],
  [/^(WebFetch|WebSearch)$/, 'web'],
  [/^(Agent|Task|SendMessage|Workflow)$/, 'team'],
]

/** { state, action } for an event, or null when it says nothing new. */
export function statusOf(event) {
  switch (event?.hook_event_name) {
    case 'UserPromptSubmit':
      return { state: 'working', action: 'think' }
    case 'PreToolUse': {
      const tool = String(event.tool_name ?? '')
      if (tool === 'AskUserQuestion') return { state: 'waiting', action: null }
      const action = TOOLS.find(([names]) => names.test(tool))?.[1] ?? 'think'
      return { state: 'working', action }
    }
    case 'PermissionRequest':
    case 'Stop':
    case 'StopFailure':
      return { state: 'waiting', action: null }
    case 'SessionEnd':
      return { state: 'gone', action: null }
    default:
      return null
  }
}

const same = (a, b) => a?.state === b?.state && a?.action === b?.action
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8').catch(() => 'null'))
async function writeJson(file, value) {
  const draft = file + '.' + randomUUID()
  await writeFile(draft, JSON.stringify(value), { mode: 0o600 })
  await rename(draft, file)
}

async function lock(folder) {
  try {
    await mkdir(folder)
    return true
  } catch {
    // a sender that was killed must not block the next ones forever
    const made = await stat(folder).catch(() => null)
    if (made && Date.now() - made.mtimeMs > LOCK_LIFE)
      await rm(folder, { recursive: true, force: true })
    return false
  }
}

/** The hook itself: remember what to say and make sure someone will say it. */
export async function remember(event, base = join(tmpdir(), 'chronicle-office')) {
  const status = statusOf(event)
  if (!status || !event.session_id) return null
  await mkdir(base, { recursive: true, mode: 0o700 })
  const name = createHash('sha256').update(String(event.session_id)).digest('hex').slice(0, 24),
    file = join(base, name)
  // the number the site sees is random and says nothing about the session
  const id = (await readJson(file + '.id')) ?? randomUUID()
  await writeJson(file + '.id', id)
  await writeJson(file + '.want', status)
  const sent = await readJson(file + '.sent')
  return same(sent?.status, status) ? null : file
}

/** Says the latest status, not more often than every 30 seconds. One sender per session. */
export async function deliver(file, post) {
  while (await lock(file + '.lock')) {
    try {
      for (;;) {
        const sent = await readJson(file + '.sent'),
          left = (sent?.at ?? 0) + EVERY - Date.now()
        if (left > 0) await new Promise((resolve) => setTimeout(resolve, left))
        const status = await readJson(file + '.want')
        if (!status || same(sent?.status, status)) break
        const ok = await post({
          agents: [{ id: await readJson(file + '.id'), ai: 'claude', ...status }],
        })
        await writeJson(file + '.sent', { status: ok ? status : null, at: Date.now(), ok })
        // the site is out of reach: the next event tries again
        if (!ok) break
      }
    } finally {
      await rm(file + '.lock', { recursive: true, force: true })
    }
    // something may have changed between the last look and the unlocking
    const sent = await readJson(file + '.sent')
    if (!sent?.ok || same(sent.status, await readJson(file + '.want'))) return
  }
}

/** The key is a network secret of the cloud environment: it is added to the request on its way. */
async function post(report) {
  const site = process.env.CHRONICLE_URL || SITE,
    key = process.env.CHRONICLE_OFFICE_KEY
  try {
    const response = await fetch(site + '/api/office/status', {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { Authorization: 'Bearer ' + key } : {}),
      },
      body: JSON.stringify(report),
      signal: AbortSignal.timeout(15000),
    })
    return response.ok
  } catch {
    return false
  }
}

async function main() {
  if (process.argv[2] === '--deliver') return deliver(process.argv[3], post)
  if (process.env.CLAUDE_CODE_REMOTE !== 'true') return
  let text = ''
  for await (const chunk of process.stdin) text += chunk
  const file = await remember(JSON.parse(text))
  if (!file) return
  // the sender lives on its own, so the session never waits for the site
  spawn(process.execPath, [fileURLToPath(import.meta.url), '--deliver', file], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, NODE_USE_ENV_PROXY: '1' },
  }).unref()
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  // a broken office must never get in the way of the work
  main().catch(() => {})
