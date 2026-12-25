// Chronicle as an MCP server (Streamable HTTP, stateless JSON responses). AI apps — ChatGPT,
// Codex, Claude — add https://<site>/api/mcp as a connector, sign in through OAuth
// (/oauth/authorize) and then call the tools in lib/integrations/chronicle.mjs as that user.
import { query, transaction } from '@/lib/db'
import { tools, execute, BridgeError } from '@/lib/integrations/chronicle.mjs'
import { consumeRateLimit } from '@/lib/rate-limit'
import { siteUrl, userForToken } from '@/lib/oauth'
import { reply, preflight, CORS } from '@/lib/oauth-http'
import { ApiError } from '@/lib/api-error'
import { apiTools, API_TOOL_NAMES, runApiTool, ApiToolError } from '@/lib/integrations/api-tools'
import {
  timetableTools,
  TIMETABLE_TOOL_NAMES,
  runTimetableTool,
} from '@/lib/integrations/timetable-tools'
import { access, toolAllowed } from '@/lib/sections.mjs'
import { brainTools, BRAIN_TOOL_NAMES, runBrainTool } from '@/lib/integrations/brain-tools'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']
// link codes are for the old ChatGPT bridge; OAuth already says who the user is
const TOOLS = [
  ...tools.filter((t) => t.name !== 'link_account'),
  ...timetableTools,
  ...brainTools,
  ...apiTools,
]
const NAMES = new Set(TOOLS.map((t) => t.name))
const READ_TOOLS = TOOLS.filter((t) => t.annotations?.readOnlyHint)
const APP_TOOLS = TOOLS.filter((t) => t.name !== 'brain_write')
const toolsFor = (user) =>
  (user.scope === 'read' ? READ_TOOLS : user.can_sync ? TOOLS : APP_TOOLS).filter((t) =>
    toolAllowed(t.name, access(user.sections).may),
  )

const adapter = (client) => ({
  unsafe: async (sql, values) => (await client.query(sql, values)).rows,
})
const database = { ...adapter({ query }), begin: (work) => transaction((c) => work(adapter(c))) }

const result = (id, value) => ({ jsonrpc: '2.0', id, result: value })
const failure = (id, code, message) => ({
  jsonrpc: '2.0',
  id: id ?? null,
  error: { code, message },
})

function unauthorized(req) {
  const site = siteUrl(req)
  return reply({ error: 'invalid_token', error_description: 'Sign in to Chronicle first' }, 401, {
    'WWW-Authenticate': `Bearer realm="Chronicle", resource_metadata="${site}/.well-known/oauth-protected-resource"`,
  })
}

async function handle(message, user, site, authorization) {
  const { id, method, params } = message
  switch (method) {
    case 'initialize':
      return result(id, {
        protocolVersion: VERSIONS.includes(params?.protocolVersion)
          ? params.protocolVersion
          : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'chronicle', title: 'Chronicle', version: '1.0.0' },
        instructions:
          'Chronicle is the user’s personal planner: tasks, notes, folders, habits, challenges, diary, learning, experiments, schedule, the weekly class timetable and Brain (memory files shared between the user’s AI agents: brain_list, brain_read, brain_write; team.md says who does what). For anything without its own tool read api_guide and use api_get / api_call. Dates are in the user’s timezone (see get_connection). Before updating a task read it and pass its updated_at; for notes pass the current version. Never repeat a write after an uncertain timeout.',
      })
    case 'ping':
      return result(id, {})
    case 'tools/list':
      return result(id, { tools: toolsFor(user) })
    case 'tools/call': {
      const name = params?.name
      if (user.scope === 'read' && !READ_TOOLS.some((t) => t.name === name))
        return result(id, {
          content: [{ type: 'text', text: 'READ_ONLY: this key can only read Chronicle' }],
          isError: true,
        })
      if (!NAMES.has(name)) return failure(id, -32602, 'Unknown tool: ' + String(name).slice(0, 60))
      const allow = access(user.sections)
      if (!toolAllowed(name, allow.may))
        return result(id, {
          content: [
            {
              type: 'text',
              text: 'SECTION_CLOSED: the user has not opened this section of Chronicle for you (Profile → AI apps)',
            },
          ],
          isError: true,
        })
      try {
        if (API_TOOL_NAMES.has(name)) {
          const value = await runApiTool(name, params?.arguments ?? {}, { site, authorization })
          return result(id, {
            content: [{ type: 'text', text: JSON.stringify(value) }],
            structuredContent: value,
            ...(value.ok === false ? { isError: true } : {}),
          })
        }
        const value = TIMETABLE_TOOL_NAMES.has(name)
          ? await runTimetableTool(user.user_id, name, params?.arguments ?? {})
          : BRAIN_TOOL_NAMES.has(name)
            ? await runBrainTool(user.user_id, name, params?.arguments ?? {}, {
                canSync: user.can_sync,
                allow,
              })
            : await execute(database, name, params?.arguments ?? {}, null, {
                userId: user.user_id,
                siteUrl: site,
                canSync: user.can_sync,
                may: allow.may,
              })
        return result(id, {
          content: [{ type: 'text', text: JSON.stringify(value) }],
          structuredContent: Array.isArray(value) ? { items: value } : value,
        })
      } catch (error) {
        if (
          !(error instanceof BridgeError) &&
          !(error instanceof ApiError) &&
          !(error instanceof ApiToolError)
        )
          throw error
        return result(id, {
          content: [{ type: 'text', text: `${error.code}: ${error.message}` }],
          isError: true,
        })
      }
    }
    default:
      return failure(id, -32601, 'Method not found: ' + String(method).slice(0, 60))
  }
}

export async function POST(req) {
  const user = await userForToken(req.headers.get('authorization'))
  if (!user) return unauthorized(req)
  try {
    if (!(await consumeRateLimit('mcp:' + user.user_id, 120, 60)).allowed)
      return reply(failure(null, -32000, 'Too many requests, wait a minute'), 429)
    const raw = await req.text()
    if (raw.length > 300000) return reply(failure(null, -32600, 'Request too large'), 413)
    let message
    try {
      message = JSON.parse(raw)
    } catch {
      return reply(failure(null, -32700, 'Parse error'), 400)
    }
    if (Array.isArray(message))
      return reply(failure(null, -32600, 'Batching is not supported'), 400)
    if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string')
      return reply(failure(message?.id, -32600, 'Invalid request'), 400)
    // notifications (no id) need no answer
    if (message.id === undefined) return new Response(null, { status: 202, headers: CORS })
    return reply(await handle(message, user, siteUrl(req), req.headers.get('authorization')))
  } catch (error) {
    console.error('[MCP]', error?.code || error?.name)
    return reply(failure(null, -32603, 'Chronicle could not complete this request'), 500)
  }
}

// No server-initiated stream and no sessions. A person opening the address in a browser gets
// a short explanation instead of an empty error.
export function GET(req) {
  if ((req.headers.get('accept') || '').includes('text/html')) {
    const url = siteUrl(req) + '/api/mcp'
    const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chronicle для ИИ</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:560px;margin:10vh auto;padding:0 20px;color:#1d1d1f}@media(prefers-color-scheme:dark){body{background:#000;color:#f2f2f7}code{background:#222!important}}h1{font-size:28px;letter-spacing:-.02em;line-height:1.2}code{background:#f2f2f7;padding:3px 7px;border-radius:7px;word-break:break-all}ol{padding-left:22px}a{color:#007aff}</style></head>
<body><h1>Это адрес для ИИ-приложений</h1><p>В браузере здесь ничего нет — эту ссылку нужно вставить в ChatGPT, Claude или Codex:</p><p><code>${url}</code></p>
<ol><li>Вставь ссылку в приложение как новый коннектор (MCP).</li><li>Откроется страница Chronicle — нажми «Разрешить».</li></ol>
<p>Готово: подключение работает само, заново входить не нужно. Отключить — <a href="/app/profile">Профиль → ИИ-приложения</a>.</p></body></html>`
    return new Response(html, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  }
  return new Response(null, { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } })
}
export const DELETE = () =>
  new Response(null, { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } })
export const OPTIONS = preflight
