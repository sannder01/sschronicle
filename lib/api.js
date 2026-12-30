import { getServerSession } from 'next-auth'
import { authOptions } from './auth'
import { query } from './db'
import { ApiError } from './api-error.js'
import { userForToken } from './oauth.js'
import { access, sectionsForPath } from './sections.mjs'
export { ApiError } from './api-error.js'

export function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store, private', Vary: 'Cookie' },
  })
}

export async function requireUser() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) throw new ApiError(401, 'Please sign in again.', 'UNAUTHORIZED')
  return { user: session.user, session, canSync: true, ...access() }
}

export function checkOrigin(req) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return
  const origin = req.headers.get('origin')
  const expected = new URL(process.env.NEXTAUTH_URL || req.url).origin
  if (origin ? origin !== expected : req.headers.get('sec-fetch-site') !== 'same-origin') {
    throw new ApiError(403, 'This request must come from Chronicle.', 'INVALID_ORIGIN')
  }
}

export async function readJson(req, maxBytes = 262144) {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'Expected a JSON request.', 'INVALID_CONTENT_TYPE')
  }
  if (Number(req.headers.get('content-length')) > maxBytes)
    throw new ApiError(413, 'Request is too large.', 'BODY_TOO_LARGE')
  const reader = req.body?.getReader()
  if (!reader) throw new ApiError(400, 'Request body is required.')
  const chunks = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > maxBytes) {
        await reader.cancel()
        throw new ApiError(413, 'Request is too large.', 'BODY_TOO_LARGE')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  let body
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new ApiError(400, 'Invalid JSON.', 'INVALID_JSON')
  }
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new ApiError(400, 'Expected a JSON object.')
  return body
}

// AI apps (MCP / OAuth tokens and personal keys) may use the same API as the web app, except
// for anything that controls access to the account itself.
const TOKEN_DENIED = [
  '/api/auth',
  '/api/oauth',
  '/api/mcp',
  '/api/chatgpt',
  '/api/cron',
  '/api/tg-webhook',
  '/api/profile/account',
  '/api/profile/ai-apps',
  '/api/profile/ai',
  '/api/profile/chatgpt',
  '/api/profile/sessions',
  '/api/profile/telegram',
  '/api/room',
]
export const tokenAllowed = (path) =>
  !TOKEN_DENIED.some((p) => path === p || path.startsWith(p + '/'))

/**
 * The user behind `Authorization: Bearer ca_…|ck_…`, with the same limits as the MCP server.
 * `may`/`need` tell a route which sections the user opened for this app (lib/sections.mjs).
 */
async function tokenUser(req) {
  const grant = await userForToken(req.headers.get('authorization'))
  if (!grant) throw new ApiError(401, 'The access token is invalid or expired.', 'UNAUTHORIZED')
  const { pathname } = new URL(req.url)
  if (!tokenAllowed(pathname))
    throw new ApiError(403, 'AI apps cannot use this part of Chronicle.', 'FORBIDDEN_FOR_TOKEN')
  const sections = access(grant.sections)
  sectionsForPath(pathname).forEach(sections.need)
  if (grant.scope === 'read' && !['GET', 'HEAD'].includes(req.method))
    throw new ApiError(403, 'This key can only read Chronicle.', 'READ_ONLY')
  const { rows } = await query('SELECT id,name,email,image FROM users WHERE id=$1', [grant.user_id])
  if (!rows[0]) throw new ApiError(401, 'Account not found.', 'UNAUTHORIZED')
  return { user: rows[0], session: null, viaToken: true, canSync: grant.can_sync, ...sections }
}
const hasToken = (req) => /^Bearer\s+c[ak]_/i.test(req.headers.get('authorization') || '')

export function api(handler, { auth = true, csrf = true } = {}) {
  return async (req, context = {}) => {
    try {
      const token = auth && hasToken(req)
      // a Bearer token is not sent by browsers on their own, so CSRF does not apply
      if (csrf && !token) checkOrigin(req)
      const identity = token ? await tokenUser(req) : auth ? await requireUser() : {}
      const resolvedContext = context.params
        ? { ...context, params: await context.params }
        : context
      return await handler(req, resolvedContext, identity)
    } catch (error) {
      if (error instanceof ApiError)
        return json({ error: error.message, code: error.code, ...error.details }, error.status)
      console.error('[API]', error?.code || error?.name || 'Error')
      return json(
        { error: 'Unable to complete this request. Please try again.', code: 'SERVER_ERROR' },
        500,
      )
    }
  }
}

export async function assertOwnerFolder(userId, folderId, entityType, client = { query }) {
  if (folderId == null) return
  if (
    !/^\d+$/.test(String(folderId)) ||
    !Number.isSafeInteger(Number(folderId)) ||
    Number(folderId) < 1 ||
    Number(folderId) > 2147483647
  ) {
    throw new ApiError(400, 'Invalid folder_id.', 'VALIDATION_ERROR')
  }
  const { rows } = await client.query(
    'SELECT id FROM folders WHERE id=$1 AND user_id=$2 AND entity_type=$3',
    [folderId, userId, entityType],
  )
  if (!rows.length) throw new ApiError(404, 'Folder not found.', 'NOT_FOUND')
}
