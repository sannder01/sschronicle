// Shapes of the "Brain" section, shared by the server, the page and the tests.
import { ApiError } from '../api-error.js'

export const TEAM_FILE = 'team.md'
export const MAX_CONTENT = 100000
export const APPS = {
  claude: 'Claude',
  codex: 'Codex',
  gemini: 'Gemini',
  gpt: 'ChatGPT',
  human: 'Человек',
  other: 'Другое',
}
const MAX_AGENTS = 30
const MAX_LINKS = 100

/** The note that computers keep as ~/.claude/CLAUDE.md. */
export const isComputerNote = (title) =>
  String(title ?? '')
    .trim()
    .toLowerCase() === 'claude.md'

/** Files of the folder me/: closed to AI apps unless the user opened it for them. */
export const isPersonal = (path) => /^me\//i.test(String(path ?? '').trim())

export const SYNC_NOT_ALLOWED =
  'Этому подключению нельзя менять CLAUDE.md и «Мозг». Нужен ключ с галочкой «Ключ для моего компьютера»: Chronicle → Профиль → ИИ-приложения.'

/** `canSync` is true for the user on the site and for connections with that box ticked. */
export function assertCanSync(canSync) {
  if (!canSync) throw new ApiError(403, SYNC_NOT_ALLOWED, 'SYNC_NOT_ALLOWED')
}

const invalid = (field) => {
  throw new ApiError(400, `Invalid ${field}.`, 'VALIDATION_ERROR')
}

// These names are special on Windows whatever the extension is.
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i

/**
 * A relative path that is safe to create in a folder on Windows and Linux: at most four parts,
 * no "..", no hidden files, text extensions only. The computers write these files to disk, so
 * the sync script checks the same rules again.
 */
export function brainPath(value) {
  if (typeof value !== 'string') invalid('path')
  const path = value.trim().normalize('NFC')
  const parts = path.split('/')
  if (!path || path.length > 160 || parts.length > 4) invalid('path')
  for (const part of parts)
    if (!/^[\p{L}\p{N}_][\p{L}\p{N} _.-]*$/u.test(part) || /[ .]$/.test(part)) invalid('path')
  if (parts.some((part) => RESERVED.test(part.split('.')[0]))) invalid('path')
  if (!/\.(md|txt|json)$/.test(path)) invalid('path')
  return path
}

export function brainContent(value) {
  if (typeof value !== 'string' || value.length > MAX_CONTENT || value.includes('\0'))
    invalid('content')
  return value.replace(/\r\n?/g, '\n')
}

export function label(value, field, max, min = 0) {
  if (typeof value !== 'string') invalid(field)
  const text = value.trim()
  if (text.length < min || text.length > max || /[\0\r\n]/.test(text)) invalid(field)
  return text
}

const nodeId = (value, field) => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(value)) invalid(field)
  return value
}
const coordinate = (value) => {
  if (!Number.isFinite(value) || Math.abs(value) > 100000) invalid('position')
  return Math.round(value)
}

export function teamDocument(value) {
  if (!value || !Array.isArray(value.agents) || !Array.isArray(value.links)) invalid('team')
  if (value.agents.length > MAX_AGENTS || value.links.length > MAX_LINKS) invalid('team')
  const agents = value.agents.map((agent) => {
    if (!agent || !Object.hasOwn(APPS, agent.app)) invalid('app')
    if (typeof agent.enabled !== 'boolean') invalid('enabled')
    const instructions = agent.instructions ?? ''
    if (typeof instructions !== 'string' || instructions.length > 4000) invalid('instructions')
    return {
      id: nodeId(agent.id, 'agent id'),
      app: agent.app,
      name: label(agent.name, 'name', 60, 1),
      role: label(agent.role ?? '', 'role', 160),
      instructions: brainContent(instructions).trim(),
      enabled: agent.enabled,
      x: coordinate(agent.x),
      y: coordinate(agent.y),
    }
  })
  const ids = new Set(agents.map((agent) => agent.id))
  if (ids.size !== agents.length) invalid('agent id')
  const pairs = new Set()
  const links = value.links.map((link) => {
    if (!link || !ids.has(link.from) || !ids.has(link.to) || link.from === link.to) invalid('link')
    const pair = `${link.from}>${link.to}`
    if (pairs.has(pair)) invalid('link')
    pairs.add(pair)
    return { from: link.from, to: link.to, label: label(link.label ?? '', 'link label', 80) }
  })
  return { agents, links }
}

/**
 * The team a new account starts from: Claude leads and hands work out. The Codex agents are
 * paused until the user turns them on.
 */
export const DEFAULT_TEAM = {
  agents: [
    {
      id: 'me',
      app: 'human',
      name: 'Я',
      role: 'Ставлю задачу и принимаю результат',
      instructions: '',
      enabled: true,
      x: 0,
      y: 170,
    },
    {
      id: 'prompts',
      app: 'codex',
      name: 'Промты',
      role: 'Превращает идею в точные задания',
      instructions: '',
      enabled: false,
      x: 320,
      y: 0,
    },
    {
      id: 'design',
      app: 'claude',
      name: 'Дизайн',
      role: 'Интерфейс, вёрстка и сборка проекта',
      instructions: '',
      enabled: true,
      x: 640,
      y: 170,
    },
    {
      id: 'research',
      app: 'gemini',
      name: 'Ресёрч',
      role: 'Ищет готовые решения и документацию',
      instructions: 'Проверяй лицензию и давай ссылки на источники.',
      enabled: true,
      x: 980,
      y: 30,
    },
    {
      id: 'backend',
      app: 'codex',
      name: 'Бэкенд',
      role: 'Сервер, API и база данных',
      instructions: '',
      enabled: false,
      x: 980,
      y: 310,
    },
  ],
  links: [
    { from: 'me', to: 'design', label: 'задача' },
    { from: 'me', to: 'prompts', label: 'идея' },
    { from: 'prompts', to: 'design', label: 'задание' },
    { from: 'design', to: 'research', label: 'что найти' },
    { from: 'design', to: 'backend', label: 'контракт API' },
  ],
}

/** The scheme as a short text that any AI can read at the start of a session. */
export function teamMarkdown({ agents, links }) {
  const byId = new Map(agents.map((agent) => [agent.id, agent]))
  const title = (agent) => `${agent.name} (${APPS[agent.app]})`
  const out = [
    '# Команда агентов',
    '',
    'Файл собран со схемы в Chronicle → Мозг → Агенты. Правь схему там, а не этот файл.',
    'Агентов «на паузе» не вызывай, пока пользователь сам не попросит: их работу делает тот, кто ведёт задачу.',
    '',
    '## Роли',
    '',
  ]
  for (const agent of agents) {
    out.push(
      `- **${title(agent)}**${agent.enabled ? '' : ' [на паузе]'}${agent.role ? `: ${agent.role}` : ''}`,
    )
    if (agent.instructions)
      out.push(...agent.instructions.split('\n').map((line) => `  ${line}`.trimEnd()))
  }
  if (links.length) {
    out.push('', '## Кто кому передаёт', '')
    for (const link of links)
      out.push(
        `- ${title(byId.get(link.from))} → ${title(byId.get(link.to))}${link.label ? `: ${link.label}` : ''}`,
      )
  }
  return out.join('\n') + '\n'
}
