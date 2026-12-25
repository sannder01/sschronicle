// Chronicle Office: shows the AI agents of this computer in the office on the site.
//
//   node office-sync.mjs
//
// It listens to the local office (http://localhost:9876) and tells the site only this: a random
// number for each agent, which AI it is, whether it works, waits or rests, and the kind of action.
// Texts, file names, commands, project and chat names never leave the computer. It opens no ports.
// Needs Node.js 22 or newer and nothing else. The key is asked once and kept in ~/.chronicle-office.key
import { randomUUID } from 'node:crypto'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { pathToFileURL } from 'node:url'

const EVERY = 30000 // the site hears from this computer at most this often
const MAX_AGENTS = 40

const aiOf = (provider) => (['claude', 'codex', 'gemini'].includes(provider) ? provider : 'other')

/** The kind of action from the office's status line. The line itself is thrown away. */
export function actionOf(status, kind) {
  const line = String(status ?? '')
  if (kind === 'ask' || /^Waiting for your answer/.test(line)) return 'ask'
  if (/^(Editing|Writing|Using (apply_patch|MultiEdit))/.test(line)) return 'write'
  if (/^(Fetching web|Searching the web|Using web)/.test(line)) return 'web'
  if (/^(Reading|Searching)/.test(line)) return 'read'
  if (/^(Subtask|Running subtask|Spawning|Sending task|Waiting for \d|→)/.test(line)) return 'team'
  if (/^(Running|Streaming command|Polling command)/.test(line)) return 'run'
  return 'think'
}

/** Turns messages of the local office into short reports. Knows nothing about the network. */
export class Statuses {
  constructor() {
    this.agents = new Map() // number in the local office -> { id, ai, state, action }
    this.known = new Map() // random id -> what the site already has
    this.fresh = true
  }

  /** The office was closed or restarted: its numbers mean nothing now. */
  clear() {
    this.agents.clear()
  }

  set(number, change) {
    const agent = this.agents.get(number)
    if (agent) Object.assign(agent, change)
  }

  add(number, provider, state = 'idle') {
    if (!Number.isInteger(number) || this.agents.has(number)) return
    this.agents.set(number, { id: randomUUID(), ai: aiOf(provider), state, action: null })
  }

  read(message) {
    const { type, id } = message ?? {}
    switch (type) {
      case 'existingAgents':
        this.clear()
        for (const number of message.agents ?? []) {
          const session = message.sessionStates?.[number]?.state
          if (session !== 'dead' && session !== 'stale')
            this.add(number, message.providers?.[number])
        }
        break
      case 'agentCreated':
        this.add(id, message.provider)
        break
      case 'agentClosed':
        this.agents.delete(id)
        break
      case 'agentSessionState':
        if (message.state === 'dead') this.agents.delete(id)
        break
      case 'agentToolStart': {
        const action = actionOf(message.status, message.kind)
        if (action === 'ask') this.set(id, { state: 'waiting', action: null })
        else this.set(id, { state: 'working', action })
        break
      }
      case 'agentStatus':
        if (message.status === 'waiting') this.set(id, { state: 'waiting', action: null })
        else if (this.agents.get(id)?.state !== 'working')
          this.set(id, { state: 'working', action: 'think' })
        break
      case 'agentToolPermission':
      case 'agentTurnDone':
        this.set(id, { state: 'waiting', action: null })
        break
      case 'agentToolPermissionClear':
        this.set(id, { state: 'working' })
        break
    }
  }

  /** What changed since the last accepted report, or null. */
  report() {
    const agents = [],
      present = new Set()
    for (const { id, ai, state, action } of [...this.agents.values()].slice(-MAX_AGENTS)) {
      present.add(id)
      const now = state + ' ' + action
      if (this.known.get(id) !== now) agents.push({ id, ai, state, action })
    }
    for (const id of this.known.keys()) if (!present.has(id)) agents.push({ id, state: 'gone' })
    // the first report replaces what an earlier run of this program left on the site
    if (this.fresh) return { reset: true, agents: agents.slice(0, MAX_AGENTS) }
    return agents.length ? { agents: agents.slice(0, MAX_AGENTS) } : null
  }

  accepted(report) {
    this.fresh = false
    for (const { id, state, action } of report.agents)
      if (state === 'gone') this.known.delete(id)
      else this.known.set(id, state + ' ' + action)
  }
}

export function siteAddress(value) {
  const site = new URL(value || 'https://schronicle.vercel.app')
  // the key must not travel in the open; plain http is only for tests on this computer
  if (site.protocol !== 'https:' && site.hostname !== '127.0.0.1')
    throw new Error('Адрес сайта должен начинаться с https://')
  return site.origin
}

/** Sends one report. Returns 'ok', 'later' or 'denied'. */
export async function send(site, key, report) {
  try {
    const response = await fetch(site + '/api/office/status', {
      method: 'POST',
      redirect: 'error', // the key goes to this address and nowhere else
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(report),
      signal: AbortSignal.timeout(15000),
    })
    if (response.ok) return 'ok'
    return response.status === 401 ? 'denied' : 'later'
  } catch {
    return 'later'
  }
}

const KEY = /co_[\w-]{43}/
async function takeKey(file) {
  const saved = process.env.CHRONICLE_OFFICE_KEY || (await readFile(file, 'utf8').catch(() => ''))
  const found = saved.match(KEY)?.[0]
  if (found) return found
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  try {
    for (;;) {
      const key = (await terminal.question('Вставь ключ со страницы «Офис»: ')).match(KEY)?.[0]
      if (key) {
        await writeFile(file, key + '\n', { mode: 0o600 })
        return key
      }
      console.log('Это не похоже на ключ. Он начинается с co_')
    }
  } finally {
    terminal.close()
  }
}

async function main() {
  if (typeof WebSocket === 'undefined') throw new Error('Нужен Node.js 22 или новее.')
  const site = siteAddress(process.env.CHRONICLE_URL),
    port = Number(process.env.OFFICE_PORT) || 9876,
    every = Number(process.env.OFFICE_EVERY) || EVERY,
    file = join(homedir(), '.chronicle-office.key'),
    key = await takeKey(file),
    statuses = new Statuses()

  let wasOpen
  const connect = () => {
    const socket = new WebSocket('ws://127.0.0.1:' + port)
    socket.onopen = () => {
      wasOpen = true
      console.log('Офис найден, статусы идут на ' + site)
      socket.send(JSON.stringify({ type: 'webviewReady' }))
    }
    socket.onmessage = (event) => {
      try {
        statuses.read(JSON.parse(event.data))
      } catch {
        // not a message for us
      }
    }
    socket.onclose = () => {
      if (wasOpen !== false) console.log('Офис закрыт. Жду, когда откроется.')
      wasOpen = false
      statuses.clear()
      setTimeout(connect, 10000)
    }
    socket.onerror = () => {}
  }
  connect()

  let pause = Math.min(3000, every)
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, pause))
    pause = Math.min(2000, every)
    const report = statuses.report()
    if (!report) continue
    const result = await send(site, key, report)
    if (result === 'denied') {
      await rm(file, { force: true })
      throw new Error('Ключ больше не работает. Создай новый на странице «Офис» и запусти снова.')
    }
    if (result === 'ok') statuses.accepted(report)
    pause = every
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
    setTimeout(() => process.exit(), 100)
  })
