// Chronicle as an MCP server (Streamable HTTP, stateless JSON responses). AI apps — ChatGPT,
// Codex, Claude — add https://<site>/api/mcp as a connector, sign in through OAuth
// (/oauth/authorize) and then call the tools in lib/integrations/chronicle.mjs as that user.
import { query, transaction } from '@/lib/db'
import { tools, execute, BridgeError } from '@/lib/integrations/chronicle.mjs'
import { consumeRateLimit } from '@/lib/rate-limit'
import { siteUrl, userForToken } from '@/lib/oauth'
import { reply, preflight, CORS } from '@/lib/oauth-http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']
// link codes are for the old ChatGPT bridge; OAuth already says who the user is
const TOOLS = tools.filter((t) => t.name !== 'link_account')
const NAMES = new Set(TOOLS.map((t) => t.name))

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

async function handle(message, user, site) {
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
          'Chronicle is the user’s personal planner: tasks, notes and folders. Dates are in the user’s timezone (see get_connection). Before updating a task read it and pass its updated_at; for notes pass the current version. Never repeat a write after an uncertain timeout.',
      })
    case 'ping':
      return result(id, {})
    case 'tools/list':
      return result(id, { tools: TOOLS })
    case 'tools/call': {
      const name = params?.name
      if (!NAMES.has(name)) return failure(id, -32602, 'Unknown tool: ' + String(name).slice(0, 60))
      try {
        const value = await execute(database, name, params?.arguments ?? {}, null, {
          userId: user.user_id,
          siteUrl: site,
        })
        return result(id, {
          content: [{ type: 'text', text: JSON.stringify(value) }],
          structuredContent: Array.isArray(value) ? { items: value } : value,
        })
      } catch (error) {
        if (!(error instanceof BridgeError)) throw error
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
    return reply(await handle(message, user, siteUrl(req)))
  } catch (error) {
    console.error('[MCP]', error?.code || error?.name)
    return reply(failure(null, -32603, 'Chronicle could not complete this request'), 500)
  }
}

// No server-initiated stream and no sessions: GET/DELETE are not offered.
export const GET = () =>
  new Response(null, { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } })
export const DELETE = GET
export const OPTIONS = preflight
