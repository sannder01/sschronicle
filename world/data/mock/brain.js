import { addDays } from '@/lib/dates'
import { DEFAULT_TEAM, teamMarkdown } from '@/lib/brain/format.mjs'

export default function brain({ db, serve, refuse, today, id }) {
  const start = today()
  const now = new Date().toISOString()
  db.brainTeam = structuredClone(DEFAULT_TEAM)
  db.brainTeamVersion = 1
  db.brainFiles = [
    { id: 1, path: 'projects/chronicle.md', content: '# Chronicle\n\nЛичный планировщик, построенный как живой фэнтези-мир.\n- Главная: башня с часами дня\n- Дневник: каминная комната\n', version: 3, updated_by: 'Рабочий ПК', updated_at: now },
    { id: 2, path: 'web/libraries.md', content: '# Библиотеки\n\nИспользуем только бесплатные открытые библиотеки (MIT / Apache-2.0 / CC0).\n', version: 2, updated_by: 'Ноутбук', updated_at: `${addDays(start, -1)}T16:10:00.000Z` },
    { id: 3, path: 'study/optics-notes.md', content: '# Оптика\n\nНе забыть проверить формулу тонкой линзы и дифракционную решётку перед экзаменом.\n', version: 1, updated_by: 'Рабочий ПК', updated_at: `${addDays(start, -3)}T11:20:00.000Z` },
    { id: 4, path: 'me/goals.md', content: '# Цели на сезон\n\n1. Сдать сессию без долгов.\n2. Дочитать две книги по истории маяков.\n', version: 1, updated_by: 'Рабочий ПК', updated_at: `${addDays(start, -5)}T20:00:00.000Z` },
    { id: 5, path: 'team.md', content: teamMarkdown(db.brainTeam), version: 1, updated_by: 'Chronicle', updated_at: now },
  ]
  db.brainDevices = [
    { name: 'Рабочий ПК', agent: 'claude', last_sync: now },
    { name: 'Дорожный ноутбук', agent: 'codex', last_sync: `${addDays(start, -1)}T21:40:00.000Z` },
  ]
  db.officeDevices = [
    { id: 'dev_demo01', name: 'Рабочий ПК', created_at: `${addDays(start, -14)}T10:00:00.000Z`, expires_at: `${addDays(start, 350)}T10:00:00.000Z`, last_seen_at: now },
    { id: 'dev_demo02', name: 'Ноутбук', created_at: `${addDays(start, -6)}T10:00:00.000Z`, expires_at: `${addDays(start, 358)}T10:00:00.000Z`, last_seen_at: `${addDays(start, -1)}T18:00:00.000Z` },
  ]
  db.officeAgents = [
    { id: 'ag_1', ai: 'claude', state: 'working', action: 'Собирает оранжерею привычек', since: now, device: 'Рабочий ПК' },
    { id: 'ag_2', ai: 'gemini', state: 'waiting', action: 'Ждёт подтверждения перед пушем', since: now, device: 'Рабочий ПК' },
    { id: 'ag_3', ai: 'codex', state: 'resting', action: 'Проверил тесты и отдыхает', since: `${addDays(start, -1)}T20:00:00.000Z`, device: 'Ноутбук' },
  ]
  db.aiApps = [
    { grant_id: 'grant_demo1', client_name: 'Домашний помощник (демо)', is_key: true, read_only: false, computer: true, sections: ['tasks', 'habits', 'notes', 'schedule', 'learning', 'challenges', 'lab', 'profile'], created_at: `${addDays(start, -12)}T09:00:00.000Z`, last_used_at: now },
  ]
  db.aiConfig = {
    configured: false,
    provider: null,
    model: null,
    last4: null,
    server_available: false,
    providers: [
      { id: 'groq', label: 'Groq', keys_url: 'https://console.groq.com/keys' },
      { id: 'gemini', label: 'Google Gemini', keys_url: 'https://aistudio.google.com/apikey' },
    ],
  }
  db.sessions = [
    { id: 'cur', current: true, device: 'Chrome · Windows', last_seen_at: now, created_at: `${addDays(start, -3)}T10:00:00.000Z` },
  ]

  const meta = ({ content: _c, ...rest }) => ({ ...rest, size: _c.length })

  serve({
    'GET /api/brain': () => {
      const apps = new Map()
      for (const a of db.brainTeam.agents) apps.set(a.app, Boolean(apps.get(a.app)) || a.enabled)
      return {
        files: db.brainFiles.map(meta),
        devices: db.brainDevices,
        claude_md: { id: 999, version: 1, updated_at: now, size: 420 },
        apps: [...apps].map(([app, enabled]) => ({ app, enabled })),
      }
    },
    'GET /api/brain/files/:id': ({ id: key }) => {
      const f = db.brainFiles.find((x) => x.id === Number(key)) ?? refuse(404)
      return { ...f, size: f.content.length }
    },
    'PUT /api/brain/files': ({ body }) => {
      const path = String(body.path ?? '').trim()
      if (!path) refuse(400, 'Invalid path.')
      if (path.toLowerCase() === 'team.md') refuse(403, 'team.md is generated.')
      let f = db.brainFiles.find((x) => x.path.toLowerCase() === path.toLowerCase())
      if (!f) {
        f = { id: id(), path, content: String(body.content ?? ''), version: 1, updated_by: body.device || 'Сайт', updated_at: new Date().toISOString() }
        db.brainFiles.push(f)
      } else {
        f.content = String(body.content ?? '')
        f.version += 1
        f.updated_by = body.device || 'Сайт'
        f.updated_at = new Date().toISOString()
      }
      return meta(f)
    },
    'DELETE /api/brain/files/:id': ({ id: key }) => {
      const f = db.brainFiles.find((x) => x.id === Number(key)) ?? refuse(404)
      if (f.path.toLowerCase() === 'team.md') refuse(403, 'team.md is generated.')
      db.brainFiles = db.brainFiles.filter((x) => x !== f)
      return { ok: true }
    },
    'GET /api/brain/team': () => ({ document: db.brainTeam, version: db.brainTeamVersion, markdown: teamMarkdown(db.brainTeam) }),
    'PUT /api/brain/team': ({ body }) => {
      if (body.document) db.brainTeam = body.document
      db.brainTeamVersion += 1
      const teamFile = db.brainFiles.find((f) => f.path === 'team.md')
      if (teamFile) {
        teamFile.content = teamMarkdown(db.brainTeam)
        teamFile.version += 1
      }
      return { document: db.brainTeam, version: db.brainTeamVersion, markdown: teamMarkdown(db.brainTeam) }
    },
    'GET /api/office': () => ({ devices: db.officeDevices, agents: db.officeAgents }),
    'POST /api/office/devices': ({ body }) => {
      const name = String(body.name || 'Устройство').trim()
      const dev = { id: `dev_${id()}`, name, created_at: new Date().toISOString(), expires_at: `${addDays(today(), 365)}T00:00:00.000Z`, last_seen_at: null }
      db.officeDevices.push(dev)
      return { ...dev, key: `co_demo_${Math.random().toString(36).slice(2, 18)}`, days: 365 }
    },
    'DELETE /api/office/devices': ({ query }) => {
      const did = query.get('id')
      db.officeDevices = db.officeDevices.filter((d) => d.id !== did)
      return { ok: true }
    },
    'GET /api/profile/ai-apps': () => db.aiApps,
    'POST /api/profile/ai-apps': ({ body }) => {
      const grantId = `key_${id()}`
      const grant = { grant_id: grantId, client_name: `${String(body.name || 'ИИ-агент').trim()} (ключ)`, is_key: true, read_only: !!body.read_only, computer: !!body.computer && !body.read_only, sections: body.sections ?? ['tasks', 'notes'], created_at: new Date().toISOString(), last_used_at: null }
      db.aiApps.push(grant)
      return { id: grantId, key: `ck_demo_${Math.random().toString(36).slice(2, 22)}`, read_only: grant.read_only, computer: grant.computer, sections: grant.sections, days: 365 }
    },
    'PATCH /api/profile/ai-apps': ({ body }) => {
      const g = db.aiApps.find((x) => x.grant_id === body.id)
      if (g) Object.assign(g, { sections: body.sections, computer: body.computer })
      return db.aiApps
    },
    'DELETE /api/profile/ai-apps': ({ query }) => {
      const gid = query.get('id')
      db.aiApps = db.aiApps.filter((x) => x.grant_id !== gid)
      return { ok: true }
    },
    'GET /api/profile/ai': () => db.aiConfig,
    'GET /api/profile/ai/models': () => ({ models: ['gemini-2.5-flash', 'gemini-3.5-flash'], default_model: 'gemini-2.5-flash' }),
    'POST /api/profile/ai/models': ({ body }) => ({
      models: body.provider === 'groq' ? ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile'] : ['gemini-2.5-flash', 'gemini-3.5-flash'],
      default_model: body.provider === 'groq' ? 'openai/gpt-oss-120b' : 'gemini-2.5-flash',
    }),
    'PUT /api/profile/ai': ({ body }) => {
      Object.assign(db.aiConfig, { configured: true, provider: body.provider || 'gemini', model: body.model || 'gemini-2.5-flash', last4: body.api_key ? String(body.api_key).slice(-4) : db.aiConfig.last4 })
      return db.aiConfig
    },
    'DELETE /api/profile/ai': () => {
      Object.assign(db.aiConfig, { configured: false, provider: null, model: null, last4: null })
      return { ok: true }
    },
    'GET /api/profile/sessions': () => db.sessions,
    'DELETE /api/profile/sessions': () => ({ ok: true }),
    'GET /api/profile/export': () => ({ exported_at: new Date().toISOString(), profile: db.profile, tasks: db.tasks, habits: db.habits, notes: db.notes, diary: db.diary }),
    'POST /api/profile/telegram': () => ({ url: 'https://t.me/example_bot?start=link_demo', expires_at: new Date(Date.now() + 600000).toISOString() }),
    'PATCH /api/profile/telegram': ({ body }) => {
      Object.assign(db.profile.telegram, body)
      return db.profile.telegram
    },
    'DELETE /api/profile/telegram': () => {
      db.profile.telegram.connected = false
      return db.profile.telegram
    },
  })
}
