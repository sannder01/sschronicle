// Signatures the user's computers put on CLAUDE.md ("note:CLAUDE.md") and Brain files
// ("brain:web/libs.md"). Only those computers have the key: the site stores a signature and
// hands it to the other computers, it cannot check or make one.
import { query } from '../db.js'
import { ApiError } from '../api-error.js'
import { CLAUDE_MD_TITLE } from '../integrations/chronicle.mjs'
import { brainPath, isPersonal } from './format.mjs'

const NOTE = 'note:' + CLAUDE_MD_TITLE
const BRAIN = 'brain:'
const MAX_ITEMS = 300
export const DELETED = 'deleted'

const invalid = (field) => {
  throw new ApiError(400, `Invalid ${field}.`, 'VALIDATION_ERROR')
}

export function signatureItems(value) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_ITEMS) invalid('items')
  const names = new Set()
  return value.map((item) => {
    const name = String(item?.name ?? '')
    if (name !== NOTE && !(name.startsWith(BRAIN) && brainPath(name.slice(BRAIN.length))))
      invalid('name')
    if (names.has(name)) invalid('name')
    names.add(name)
    if (item.hash !== DELETED && !/^[0-9a-f]{64}$/.test(item.hash)) invalid('hash')
    if (typeof item.signature !== 'string' || !/^[\w.-]{20,200}$/.test(item.signature))
      invalid('signature')
    return { name, hash: item.hash, signature: item.signature }
  })
}

const hidden = (allow, name) =>
  name === NOTE
    ? !allow.may('notes')
    : !allow.may('brain') || (isPersonal(name.slice(BRAIN.length)) && !allow.may('me'))
const needEither = (allow) => {
  if (!allow.may('notes')) allow.need('brain')
}

export async function listSignatures(userId, allow) {
  needEither(allow)
  const { rows } = await query(
    'SELECT name,hash,signature FROM computer_signatures WHERE user_id=$1 ORDER BY name',
    [userId],
  )
  return { items: rows.filter((row) => !hidden(allow, row.name)) }
}

/**
 * Keeps the signatures that match what the site holds right now; one made for an older text is
 * skipped, so it cannot replace the signature of a newer one. Returns the names it kept.
 */
export async function saveSignatures(userId, body, allow) {
  needEither(allow)
  const items = signatureItems(body.items).filter((item) => !hidden(allow, item.name))
  const { rows } = await query(
    `WITH current AS (
       SELECT '${BRAIN}' || path AS name, deleted, content FROM brain_files WHERE user_id=$1
       UNION ALL
       (SELECT $5, FALSE, content FROM notes WHERE user_id=$1 AND deleted_at IS NULL AND title=$6
        ORDER BY updated_at DESC,id DESC LIMIT 1)
     ), given AS (
       SELECT * FROM unnest($2::text[],$3::text[],$4::text[]) AS t(name,hash,signature)
     )
     INSERT INTO computer_signatures(user_id,name,hash,signature)
     SELECT $1, given.name, given.hash, given.signature FROM given JOIN current USING (name)
     WHERE given.hash = CASE WHEN current.deleted THEN '${DELETED}' ELSE encode(sha256(convert_to(
       replace(replace(current.content, E'\\r\\n', E'\\n'), E'\\r', E'\\n'), 'UTF8')), 'hex') END
     ON CONFLICT (user_id,name) DO UPDATE
       SET hash=EXCLUDED.hash, signature=EXCLUDED.signature, updated_at=NOW()
     RETURNING name`,
    [
      userId,
      items.map((item) => item.name),
      items.map((item) => item.hash),
      items.map((item) => item.signature),
      NOTE,
      CLAUDE_MD_TITLE,
    ],
  )
  return { saved: rows.map((row) => row.name) }
}
