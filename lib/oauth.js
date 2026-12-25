// OAuth 2.1 authorization server for AI apps (ChatGPT, Claude, Codex…) that use the MCP
// endpoint. Public clients only (no client secret), PKCE S256 required, dynamic client
// registration (RFC 7591). Access tokens live 1 hour, refresh tokens 60 days and rotate.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { query, transaction } from './db.js'
import { ApiError } from './api-error.js'
import { SECTIONS, grantSections, sectionList } from './sections.mjs'

export const ACCESS_TTL = 3600
const REFRESH_DAYS = 60
const CODE_TTL_SECONDS = 300
const MAX_CLIENTS = 5000

export const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const secret = (prefix) => prefix + randomBytes(32).toString('base64url')

/** The public address of this site, e.g. https://schronicle.vercel.app */
export function siteUrl(req) {
  return (process.env.NEXTAUTH_URL || new URL(req.url).origin).replace(/\/$/, '')
}

export class OAuthError extends Error {
  constructor(error, description, status = 400) {
    super(description)
    this.error = error
    this.status = status
  }
}

/** https anywhere, http only for apps on this computer (loopback), never javascript: etc. */
export function validRedirectUri(uri) {
  if (typeof uri !== 'string' || uri.length > 1000) return false
  let url
  try {
    url = new URL(uri)
  } catch {
    return false
  }
  if (url.hash || url.username || url.password) return false
  if (url.protocol === 'https:') return true
  return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
}

export async function registerClient(body) {
  const uris = body?.redirect_uris
  if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every(validRedirectUri))
    throw new OAuthError('invalid_redirect_uri', 'redirect_uris must be https URLs')
  const method = body.token_endpoint_auth_method
  if (method && method !== 'none')
    throw new OAuthError(
      'invalid_client_metadata',
      'Only public clients are supported (token_endpoint_auth_method "none")',
    )
  const name =
    typeof body.client_name === 'string' && body.client_name.trim()
      ? body.client_name.trim().slice(0, 200)
      : 'AI app'
  const count = (await query('SELECT COUNT(*)::int AS n FROM oauth_clients')).rows[0].n
  if (count >= MAX_CLIENTS) {
    // drop registrations nobody ever finished
    await query(
      `DELETE FROM oauth_clients c WHERE created_at < NOW() - INTERVAL '1 day'
       AND NOT EXISTS (SELECT 1 FROM oauth_tokens t WHERE t.client_id=c.client_id)`,
    )
  }
  const clientId = 'chr_' + randomBytes(16).toString('hex')
  await query('INSERT INTO oauth_clients(client_id,client_name,redirect_uris) VALUES($1,$2,$3)', [
    clientId,
    name,
    uris,
  ])
  return {
    client_id: clientId,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: name,
    redirect_uris: uris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  }
}

export async function getClient(clientId) {
  if (typeof clientId !== 'string' || clientId.length > 100) return null
  const { rows } = await query(
    'SELECT client_id,client_name,redirect_uris FROM oauth_clients WHERE client_id=$1',
    [clientId],
  )
  return rows[0] || null
}

/**
 * Checks an authorization request. Returns the client, or throws with `redirect: false` when
 * the error must not be sent to an unverified redirect URI.
 */
export async function checkAuthorizeRequest(p) {
  const client = await getClient(p.client_id)
  if (!client)
    throw Object.assign(new OAuthError('invalid_client', 'Unknown app'), { redirect: false })
  if (!client.redirect_uris.includes(p.redirect_uri))
    throw Object.assign(new OAuthError('invalid_request', 'Unknown redirect address'), {
      redirect: false,
    })
  if (p.response_type !== 'code')
    throw new OAuthError('unsupported_response_type', 'Only response_type=code is supported')
  if (p.code_challenge_method !== 'S256' || !/^[\w-]{43,128}$/.test(p.code_challenge || ''))
    throw new OAuthError('invalid_request', 'PKCE with S256 is required')
  return client
}

export function redirectWith(uri, params) {
  const url = new URL(uri)
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') url.searchParams.set(k, v)
  return url.toString()
}

/** `canSync`: the user also let the app change CLAUDE.md and Brain. `sections`: what it may see. */
export async function issueCode(userId, p, { canSync = false, sections }) {
  const code = secret('cc_')
  await query(
    `INSERT INTO oauth_codes(code_hash,client_id,user_id,redirect_uri,code_challenge,expires_at,can_sync,sections)
     VALUES($1,$2,$3,$4,$5,NOW() + make_interval(secs => $6),$7,$8)`,
    [
      sha256(code),
      p.client_id,
      userId,
      p.redirect_uri,
      p.code_challenge,
      CODE_TTL_SECONDS,
      canSync,
      sections,
    ],
  )
  if (Math.random() < 0.05) await query('DELETE FROM oauth_codes WHERE expires_at < NOW()')
  return code
}

async function issueTokens(client, clientId, userId, grantId, { can_sync: canSync, sections }) {
  const access = secret('ca_'),
    refresh = secret('cr_')
  await client.query(
    `INSERT INTO oauth_tokens(token_hash,kind,grant_id,client_id,user_id,expires_at,can_sync,sections) VALUES
     ($1,'access',$3,$4,$5,NOW() + make_interval(secs => $6),$8,$9),
     ($2,'refresh',$3,$4,$5,NOW() + make_interval(days => $7),$8,$9)`,
    [
      sha256(access),
      sha256(refresh),
      grantId,
      clientId,
      userId,
      ACCESS_TTL,
      REFRESH_DAYS,
      canSync,
      sections,
    ],
  )
  return {
    access_token: access,
    token_type: 'Bearer',
    expires_in: ACCESS_TTL,
    refresh_token: refresh,
    scope: 'chronicle',
  }
}

/**
 * One change of a connection at a time: a refresh replaces its tokens, and a disconnect or a new
 * choice of sections made at that moment must not miss the fresh ones.
 */
const lockGrant = (client, grantId) =>
  client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [grantId])

const sameText = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export async function exchangeToken(p) {
  if (p.grant_type === 'authorization_code') {
    if (!p.code || !p.code_verifier || !p.redirect_uri || !p.client_id)
      throw new OAuthError(
        'invalid_request',
        'code, code_verifier, redirect_uri and client_id are required',
      )
    // single use: the code is gone after any attempt, even a failed one
    const { rows } = await query(
      'DELETE FROM oauth_codes WHERE code_hash=$1 RETURNING *, expires_at > NOW() AS fresh',
      [sha256(String(p.code))],
    )
    const row = rows[0]
    if (!row || !row.fresh) throw new OAuthError('invalid_grant', 'The code is invalid or expired')
    if (row.client_id !== p.client_id || row.redirect_uri !== p.redirect_uri)
      throw new OAuthError('invalid_grant', 'The code was issued to another app')
    const challenge = createHash('sha256').update(String(p.code_verifier)).digest('base64url')
    if (!sameText(challenge, row.code_challenge))
      throw new OAuthError('invalid_grant', 'PKCE verification failed')
    return issueTokens({ query }, row.client_id, row.user_id, randomBytes(12).toString('hex'), row)
  }
  if (p.grant_type === 'refresh_token') {
    if (!p.refresh_token) throw new OAuthError('invalid_request', 'refresh_token is required')
    return transaction(async (client) => {
      const hash = sha256(String(p.refresh_token))
      const found = await client.query('SELECT grant_id FROM oauth_tokens WHERE token_hash=$1', [
        hash,
      ])
      if (found.rows[0]) await lockGrant(client, found.rows[0].grant_id)
      const { rows } = await client.query(
        `DELETE FROM oauth_tokens WHERE token_hash=$1 AND kind='refresh'
         RETURNING grant_id,client_id,user_id,can_sync,sections, expires_at > NOW() AS fresh`,
        [hash],
      )
      const row = rows[0]
      if (!row || !row.fresh || (p.client_id && p.client_id !== row.client_id))
        throw new OAuthError('invalid_grant', 'The refresh token is invalid or expired')
      // rotate: old access tokens of this grant go too
      await client.query("DELETE FROM oauth_tokens WHERE grant_id=$1 AND kind='access'", [
        row.grant_id,
      ])
      return issueTokens(client, row.client_id, row.user_id, row.grant_id, row)
    })
  }
  throw new OAuthError('unsupported_grant_type', 'Use authorization_code or refresh_token')
}

/** The user behind a Bearer access token or personal key, or null. */
export async function userForToken(authorization) {
  const token = /^Bearer\s+(c[ak]_[\w-]{20,100})$/i.exec(authorization || '')?.[1]
  if (!token) return null
  const { rows } = await query(
    `UPDATE oauth_tokens SET last_used_at=NOW()
     WHERE token_hash=$1 AND kind IN ('access','key') AND expires_at > NOW()
     RETURNING user_id, client_id, scope, can_sync, sections`,
    [sha256(token)],
  )
  return rows[0] ? { ...rows[0], sections: grantSections(rows[0]) } : null
}

const KEY_DAYS = 365
const MAX_KEYS = 20

/**
 * A personal key for an AI agent: shown once, lives a year, can be read-only. `computer`: the key
 * may also change CLAUDE.md and Brain (the sync script on the user's own computer needs that, and
 * every section with it).
 */
export async function createKey(userId, { name, readOnly, computer, sections }) {
  const canSync = Boolean(computer) && !readOnly
  const allowed = sectionList(sections, canSync ? SECTIONS : undefined)
  const label =
    (typeof name === 'string' && name.trim() ? name.trim() : 'ИИ-агент').slice(0, 80) + ' (ключ)'
  const { rows } = await query(
    "SELECT COUNT(*)::int AS n FROM oauth_tokens WHERE user_id=$1 AND kind='key' AND expires_at > NOW()",
    [userId],
  )
  if (rows[0].n >= MAX_KEYS)
    throw new ApiError(
      409,
      `Up to ${MAX_KEYS} keys. Disconnect unused ones first.`,
      'LIMIT_REACHED',
    )
  const key = secret('ck_')
  const clientId = 'key_' + randomBytes(12).toString('hex')
  await transaction(async (client) => {
    await client.query(
      "INSERT INTO oauth_clients(client_id,client_name,redirect_uris) VALUES($1,$2,'{}')",
      [clientId, label],
    )
    await client.query(
      `INSERT INTO oauth_tokens(token_hash,kind,grant_id,client_id,user_id,scope,expires_at,can_sync,sections)
       VALUES($1,'key',$2,$3,$4,$5,NOW() + make_interval(days => $6),$7,$8)`,
      [
        sha256(key),
        clientId,
        clientId,
        userId,
        readOnly ? 'read' : 'full',
        KEY_DAYS,
        canSync,
        allowed,
      ],
    )
  })
  return {
    key,
    id: clientId,
    read_only: Boolean(readOnly),
    computer: canSync,
    sections: allowed,
    days: KEY_DAYS,
  }
}

/** Apps the user approved, for Profile. */
export async function listGrants(userId) {
  const { rows } = await query(
    `SELECT t.grant_id, c.client_name, MIN(t.created_at) AS created_at, MAX(t.last_used_at) AS last_used_at,
       bool_or(t.scope = 'read') AS read_only, bool_or(t.kind = 'key') AS is_key,
       bool_or(t.can_sync) AS computer, (array_agg(array_to_json(t.sections)))[1] AS sections
     FROM oauth_tokens t JOIN oauth_clients c ON c.client_id=t.client_id
     WHERE t.user_id=$1 AND t.expires_at > NOW()
     GROUP BY t.grant_id, c.client_name ORDER BY MIN(t.created_at) DESC`,
    [userId],
  )
  return rows.map((row) => ({
    ...row,
    sections: grantSections({ sections: row.sections, can_sync: row.computer }),
  }))
}

const grantName = (value) => String(value ?? '').slice(0, 40)

/** The user's new choice for a connection they already have; it applies to the next request. */
export async function updateGrant(userId, grantId, { sections, computer }) {
  const id = grantName(grantId)
  const allowed = sectionList(sections)
  const { rowCount } = await transaction(async (client) => {
    await lockGrant(client, id)
    return client.query(
      `UPDATE oauth_tokens SET sections=$3, can_sync=($4 AND scope<>'read')
       WHERE user_id=$1 AND grant_id=$2`,
      [userId, id, allowed, Boolean(computer)],
    )
  })
  if (!rowCount) throw new ApiError(404, 'Connection not found.', 'NOT_FOUND')
}

export async function revokeGrant(userId, grantId) {
  const id = grantName(grantId)
  const { rowCount } = await transaction(async (client) => {
    await lockGrant(client, id)
    return client.query('DELETE FROM oauth_tokens WHERE user_id=$1 AND grant_id=$2', [userId, id])
  })
  if (!rowCount) throw new ApiError(404, 'Connection not found.', 'NOT_FOUND')
}

/** Disconnects every AI app and key at once, the old ChatGPT link too. */
export async function revokeAll(userId) {
  const { rows } = await query(
    'SELECT DISTINCT grant_id FROM oauth_tokens WHERE user_id=$1 ORDER BY grant_id',
    [userId],
  )
  await transaction(async (client) => {
    for (const row of rows) await lockGrant(client, row.grant_id)
    await client.query('DELETE FROM oauth_tokens WHERE user_id=$1', [userId])
    await client.query('DELETE FROM oauth_codes WHERE user_id=$1', [userId])
    await client.query('DELETE FROM chatgpt_links WHERE user_id=$1', [userId])
    await client.query('DELETE FROM chatgpt_link_codes WHERE user_id=$1', [userId])
  })
  return rows.length
}

export function metadata(site) {
  return {
    issuer: site,
    authorization_endpoint: site + '/oauth/authorize',
    token_endpoint: site + '/api/oauth/token',
    registration_endpoint: site + '/api/oauth/register',
    revocation_endpoint: site + '/api/oauth/revoke',
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: ['chronicle'],
  }
}

export async function revokeToken(token) {
  if (typeof token !== 'string' || token.length > 200) return
  const { rows } = await query('SELECT grant_id FROM oauth_tokens WHERE token_hash=$1', [
    sha256(token),
  ])
  if (!rows[0]) return
  await transaction(async (client) => {
    await lockGrant(client, rows[0].grant_id)
    await client.query('DELETE FROM oauth_tokens WHERE grant_id=$1', [rows[0].grant_id])
  })
}
