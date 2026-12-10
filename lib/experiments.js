import { randomBytes } from 'node:crypto'
import { query, transaction } from './db.js'
import { ApiError } from './api-error.js'
import {
  validateExperimentDocument,
  EMPTY_EXPERIMENT_DOCUMENT,
  experimentText,
  readingMinutes,
  excerptFrom,
  normalizeTags,
  slugify,
  OUTCOMES,
} from './experiments/format.mjs'
const invalid = (field) => {
  throw new ApiError(400, `Invalid ${field}.`, `INVALID_${field.toUpperCase()}`)
}
function shape(row) {
  if (!row) return null
  const { content, user_id, ...rest } = row
  return {
    ...rest,
    id: Number(row.id),
    version: Number(row.version),
    reading_minutes: Number(row.reading_minutes),
    excerpt: excerptFrom(content),
  }
}
function experiment(row) {
  const v = shape(row)
  return v && { ...v, document: row.document }
}
function fields(body, current = {}) {
  const v = {}
  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || body.title.length > 160) invalid('title')
    v.title = body.title
  }
  if (body.summary !== undefined) {
    if (typeof body.summary !== 'string' || body.summary.length > 400) invalid('summary')
    v.summary = body.summary
  }
  if (body.tags !== undefined) {
    try {
      v.tags = normalizeTags(body.tags)
    } catch {
      invalid('tags')
    }
  }
  if (body.outcome !== undefined) {
    if (body.outcome !== null && !OUTCOMES.includes(body.outcome)) invalid('outcome')
    v.outcome = body.outcome
  }
  if (body.document !== undefined) {
    try {
      v.document = validateExperimentDocument(body.document)
    } catch (e) {
      throw new ApiError(400, e.message, 'INVALID_DOCUMENT')
    }
  }
  return { ...current, ...v }
}
const normalTag = (tag) => String(tag).trim().replace(/^#+/, '').toLowerCase().replace(/\s+/g, ' ')
const select =
  'SELECT id,user_id,title,summary,document,content,tags,outcome,status,slug,reading_minutes,version,published_at,created_at,updated_at FROM experiments'
export async function createExperiment(userId, body) {
  const v = fields(body)
  const doc = v.document ?? EMPTY_EXPERIMENT_DOCUMENT
  const content = experimentText(doc)
  const { rows } = await query(
    'INSERT INTO experiments(user_id,title,summary,document,content,tags,outcome,reading_minutes) VALUES($1,$2,$3,$4::jsonb,$5,$6,$7,$8) RETURNING *',
    [
      userId,
      v.title ?? '',
      v.summary ?? '',
      JSON.stringify(doc),
      content,
      v.tags ?? [],
      v.outcome ?? null,
      readingMinutes(doc),
    ],
  )
  return experiment(rows[0])
}
export async function getExperiment(userId, id) {
  const { rows } = await query(`${select} WHERE id=$1 AND user_id=$2`, [id, userId])
  return experiment(rows[0])
}
export async function listExperiments(userId, { status, tag, q } = {}) {
  const args = [userId],
    where = ['user_id=$1']
  if (status) {
    args.push(status)
    where.push(`status=$${args.length}`)
  }
  if (tag) {
    args.push(normalTag(tag))
    where.push(`$${args.length}=ANY(tags)`)
  }
  if (q) {
    args.push('%' + q.replace(/[\\%_]/g, '\\$&') + '%')
    where.push(
      `(title ILIKE $${args.length} ESCAPE '\\' OR summary ILIKE $${args.length} ESCAPE '\\' OR content ILIKE $${args.length} ESCAPE '\\')`,
    )
  }
  const { rows } = await query(
    `${select} WHERE ${where.join(' AND ')} ORDER BY updated_at DESC`,
    args,
  )
  return rows.map(shape)
}
export async function updateExperiment(userId, id, body) {
  return transaction(async (client) => {
    const row = (
      await client.query(`${select} WHERE id=$1 AND user_id=$2 FOR UPDATE`, [id, userId])
    ).rows[0]
    if (!row) throw new ApiError(404, 'Experiment not found.', 'NOT_FOUND')
    if (!Number.isInteger(body.version) || body.version < 1)
      throw new ApiError(400, 'Version is required.', 'VERSION_REQUIRED')
    if (Number(row.version) !== body.version)
      throw new ApiError(409, 'Experiment changed elsewhere.', 'VERSION_CONFLICT', {
        current: experiment(row),
      })
    const v = fields(body, {
      title: row.title,
      summary: row.summary,
      tags: row.tags,
      outcome: row.outcome,
      document: row.document,
    })
    const status = body.status === undefined ? row.status : body.status
    if (!['draft', 'published'].includes(status)) invalid('status')
    if (
      status === 'published' &&
      (!v.title.trim() ||
        (!experimentText(v.document) && !JSON.stringify(v.document).includes('"type":"image"')))
    )
      throw new ApiError(
        400,
        'A published experiment needs a title and content.',
        'EMPTY_EXPERIMENT',
      )
    let slug = row.slug
    if (status === 'published' && !slug) {
      for (let i = 0; i < 8; i++) {
        const suffix = randomBytes(6).readUIntBE(0, 6).toString(36).slice(0, 6).padStart(6, '0')
        const candidate = `${slugify(v.title)}-${suffix}`
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [candidate])
        const exists = await client.query('SELECT 1 FROM experiments WHERE slug=$1', [candidate])
        if (exists.rowCount) continue
        slug = candidate
        break
      }
      if (!slug) throw new ApiError(500, 'Unable to create a unique slug.', 'SLUG_CONFLICT')
    }
    const content = experimentText(v.document)
    const updated = (
      await client.query(
        "UPDATE experiments SET title=$1,summary=$2,tags=$3,outcome=$4,document=$5::jsonb,content=$6,reading_minutes=$7,status=$8,slug=$9,published_at=CASE WHEN $8='published' THEN COALESCE(published_at,NOW()) ELSE published_at END,version=version+1,updated_at=NOW() WHERE id=$10 AND user_id=$11 RETURNING *",
        [
          v.title,
          v.summary,
          v.tags,
          v.outcome,
          JSON.stringify(v.document),
          content,
          readingMinutes(v.document),
          status,
          slug,
          id,
          userId,
        ],
      )
    ).rows[0]
    return experiment(updated)
  })
}
export async function deleteExperiment(userId, id) {
  const r = await query('DELETE FROM experiments WHERE id=$1 AND user_id=$2 RETURNING id', [
    id,
    userId,
  ])
  if (!r.rowCount) throw new ApiError(404, 'Experiment not found.', 'NOT_FOUND')
}
const publicShape = (r) => ({
  slug: r.slug,
  title: r.title,
  summary: r.summary,
  excerpt: excerptFrom(r.content),
  tags: r.tags,
  outcome: r.outcome,
  reading_minutes: Number(r.reading_minutes),
  published_at: r.published_at,
  updated_at: r.updated_at,
  author: { name: r.name ?? null, avatar_id: r.avatar_id ?? null, image: r.image ?? null },
})
export async function listPublishedExperiments({
  tag = null,
  q = null,
  cursor = null,
  limit = 20,
} = {}) {
  limit = Math.max(1, Math.min(50, Number.parseInt(limit, 10) || 20))
  let after = null
  if (typeof cursor === 'string')
    try {
      const [date, id, extra] = Buffer.from(cursor, 'base64url').toString().split('|')
      const parsed = new Date(date)
      const numericId = Number(id)
      if (
        !extra &&
        Number.isFinite(parsed.valueOf()) &&
        Number.isSafeInteger(numericId) &&
        numericId > 0
      )
        after = [parsed, numericId]
    } catch {}
  const args = []
  let where = ["e.status='published'"]
  if (tag) {
    args.push(normalTag(tag))
    where.push(`$${args.length}=ANY(e.tags)`)
  }
  if (q) {
    args.push('%' + q.replace(/[\\%_]/g, '\\$&') + '%')
    where.push(
      `(e.title ILIKE $${args.length} ESCAPE '\\' OR e.summary ILIKE $${args.length} ESCAPE '\\' OR e.content ILIKE $${args.length} ESCAPE '\\')`,
    )
  }
  // The cursor carries a JS date (milliseconds), so compare and sort at millisecond precision:
  // rows published within the same millisecond are then ordered by id and never skipped.
  const at = "date_trunc('milliseconds',e.published_at)"
  if (after) {
    args.push(after[0], after[1])
    where.push(`(${at},e.id)<($${args.length - 1}::timestamptz,$${args.length}::int)`)
  }
  args.push(limit + 1)
  const { rows } = await query(
    `SELECT e.*,u.name,u.avatar_id,u.image FROM experiments e JOIN users u ON u.id=e.user_id WHERE ${where.join(' AND ')} ORDER BY ${at} DESC,e.id DESC LIMIT $${args.length}`,
    args,
  )
  const more = rows.length > limit
  const page = rows.slice(0, limit)
  return {
    items: page.map(publicShape),
    next_cursor: more
      ? Buffer.from(
          `${new Date(page.at(-1).published_at).toISOString()}|${page.at(-1).id}`,
        ).toString('base64url')
      : null,
  }
}
export async function getPublishedExperiment(slug) {
  if (typeof slug !== 'string' || !/^[a-z0-9-]{1,80}$/.test(slug)) return null
  const { rows } = await query(
    `SELECT e.*,u.name,u.avatar_id,u.image FROM experiments e JOIN users u ON u.id=e.user_id WHERE e.slug=$1 AND e.status='published'`,
    [slug],
  )
  return rows[0] ? { ...publicShape(rows[0]), document: rows[0].document } : null
}
export async function listPublishedTags(limit = 30) {
  const n = Math.max(1, Math.min(100, Number.parseInt(limit, 10) || 30))
  const { rows } = await query(
    "SELECT tag,COUNT(*)::int AS count FROM experiments e CROSS JOIN LATERAL unnest(e.tags) tag WHERE status='published' GROUP BY tag ORDER BY count DESC,tag LIMIT $1",
    [n],
  )
  return rows
}
