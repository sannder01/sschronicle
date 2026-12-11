// Learning documents: Word-like pages that live in a learning map (folder) or at the top
// level, optionally attached to one topic. Contract: docs/learning.md ("Documents").
import { query, transaction } from './db.js'
import { ApiError } from './api-error.js'
import { positiveId, text } from './validation.js'
import {
  EMPTY_DOC,
  PAPERS,
  FONTS,
  DocError,
  sanitizeDocument,
  sanitizeStickers,
  documentText,
  excerpt,
  DOC_LIMITS,
} from './learning-docs/format.mjs'

export const DOC_BODY_BYTES = 4600000
const DOCS_PER_USER = 500
const META =
  'id,map_id,node_id,title,paper,font,version,position,created_at,updated_at,LEFT(content,400) AS content'

function bad(message, code = 'VALIDATION_ERROR') {
  throw new ApiError(400, message, code)
}
function guard(fn) {
  try {
    return fn()
  } catch (e) {
    if (e instanceof DocError)
      throw new ApiError(e.code === 'DOC_TOO_LARGE' ? 413 : 400, e.message, e.code)
    throw e
  }
}
function meta(row) {
  if (!row) return null
  const { content, user_id, document, stickers, ...rest } = row // eslint-disable-line no-unused-vars
  return {
    ...rest,
    id: Number(row.id),
    map_id: row.map_id == null ? null : Number(row.map_id),
    node_id: row.node_id == null ? null : Number(row.node_id),
    version: Number(row.version),
    excerpt: excerpt(content),
  }
}
function full(row) {
  return row && { ...meta(row), document: row.document, stickers: row.stickers }
}

/** Checks the target folder (and topic) belong to the user; the topic must be in the folder. */
async function place(client, userId, mapId, nodeId) {
  const map = mapId == null ? null : positiveId(mapId, 'map_id')
  if (map != null) {
    const { rows } = await client.query('SELECT id FROM learning_maps WHERE id=$1 AND user_id=$2', [
      map,
      userId,
    ])
    if (!rows[0]) throw new ApiError(404, 'Map not found.', 'NOT_FOUND')
  }
  if (nodeId == null) return { map_id: map, node_id: null }
  const node = positiveId(nodeId, 'node_id')
  const { rows } = await client.query(
    'SELECT id,map_id FROM learning_nodes WHERE id=$1 AND user_id=$2',
    [node, userId],
  )
  if (!rows[0]) throw new ApiError(404, 'Topic not found.', 'NOT_FOUND')
  if (map != null && Number(rows[0].map_id) !== map)
    bad('The topic is in another map.', 'WRONG_MAP')
  return { map_id: Number(rows[0].map_id), node_id: node }
}

function fields(body) {
  const v = {}
  if (body.title !== undefined)
    v.title = text(body.title, { field: 'title', max: DOC_LIMITS.title, min: 0 })
  if (body.paper !== undefined) {
    if (!PAPERS.includes(body.paper)) bad('Invalid paper.', 'INVALID_PAPER')
    v.paper = body.paper
  }
  if (body.font !== undefined) {
    if (!FONTS.includes(body.font)) bad('Invalid font.', 'INVALID_FONT')
    v.font = body.font
  }
  if (body.document !== undefined) v.document = guard(() => sanitizeDocument(body.document))
  if (body.stickers !== undefined) v.stickers = guard(() => sanitizeStickers(body.stickers))
  return v
}

export async function listDocs(userId, { q } = {}) {
  const args = [userId]
  let where = 'user_id=$1'
  if (q) {
    args.push(
      '%' +
        String(q)
          .slice(0, 100)
          .replace(/[\\%_]/g, '\\$&') +
        '%',
    )
    where += ` AND (title ILIKE $2 ESCAPE '\\' OR content ILIKE $2 ESCAPE '\\')`
  }
  const { rows } = await query(
    `SELECT ${META} FROM learning_docs WHERE ${where} ORDER BY position,updated_at DESC,id`,
    args,
  )
  return rows.map(meta)
}

export async function docsOfMap(userId, mapId) {
  const { rows } = await query(
    `SELECT ${META} FROM learning_docs WHERE user_id=$1 AND map_id=$2 ORDER BY position,updated_at DESC,id`,
    [userId, mapId],
  )
  return rows.map(meta)
}

export async function createDoc(userId, body) {
  const v = fields(body)
  const doc = v.document ?? EMPTY_DOC
  return transaction(async (client) => {
    await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId])
    const { rows: c } = await client.query(
      'SELECT COUNT(*)::int AS n FROM learning_docs WHERE user_id=$1',
      [userId],
    )
    if (c[0].n >= DOCS_PER_USER) bad('Document limit reached.', 'LIMIT_REACHED')
    const at = await place(client, userId, body.map_id ?? null, body.node_id ?? null)
    const { rows } = await client.query(
      `INSERT INTO learning_docs(user_id,map_id,node_id,title,document,stickers,paper,font,content)
       VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8,$9) RETURNING *`,
      [
        userId,
        at.map_id,
        at.node_id,
        v.title ?? '',
        JSON.stringify(doc),
        JSON.stringify(v.stickers ?? []),
        v.paper ?? 'plain',
        v.font ?? 'sans',
        documentText(doc),
      ],
    )
    return full(rows[0])
  })
}

export async function getDoc(userId, docId) {
  const { rows } = await query('SELECT * FROM learning_docs WHERE id=$1 AND user_id=$2', [
    positiveId(docId),
    userId,
  ])
  if (!rows[0]) throw new ApiError(404, 'Document not found.', 'NOT_FOUND')
  const doc = full(rows[0])
  // Where it lives, for the editor's breadcrumbs.
  const crumbs = []
  if (doc.map_id != null) {
    const { rows: maps } = await query(
      'SELECT id,parent_id,title,color FROM learning_maps WHERE user_id=$1',
      [userId],
    )
    let cursor = maps.find((m) => Number(m.id) === doc.map_id)
    while (cursor && crumbs.length < 6) {
      crumbs.unshift({ id: Number(cursor.id), title: cursor.title, color: cursor.color })
      cursor = maps.find((m) => Number(m.id) === Number(cursor.parent_id))
    }
  }
  let node = null
  if (doc.node_id != null) {
    const { rows: n } = await query('SELECT id,title,status FROM learning_nodes WHERE id=$1', [
      doc.node_id,
    ])
    node = n[0] ? { id: Number(n[0].id), title: n[0].title, status: n[0].status } : null
  }
  return { ...doc, breadcrumbs: crumbs, node }
}

/**
 * Content changes (title, document, stickers, paper, font) need the version the client
 * last saw and bump it. Moving (map_id / node_id) does not need or bump the version, so a
 * move from the sidebar never makes the open editor conflict.
 */
export async function updateDoc(userId, docId, body) {
  const v = fields(body)
  const content = Object.keys(v).length > 0
  const moving = body.map_id !== undefined || body.node_id !== undefined
  if (!content && !moving) bad('Nothing to change.')
  return transaction(async (client) => {
    const { rows } = await client.query(
      'SELECT * FROM learning_docs WHERE id=$1 AND user_id=$2 FOR UPDATE',
      [positiveId(docId), userId],
    )
    const row = rows[0]
    if (!row) throw new ApiError(404, 'Document not found.', 'NOT_FOUND')
    if (content) {
      if (!Number.isInteger(body.version) || body.version < 1)
        throw new ApiError(400, 'Version is required.', 'VERSION_REQUIRED')
      if (Number(row.version) !== body.version)
        throw new ApiError(409, 'The document changed elsewhere.', 'VERSION_CONFLICT', {
          current: full(row),
        })
    }
    let at = { map_id: row.map_id, node_id: row.node_id }
    if (moving) {
      const mapId = body.map_id !== undefined ? body.map_id : row.map_id
      // Moving to another folder detaches the topic unless a topic is given.
      const nodeId =
        body.node_id !== undefined
          ? body.node_id
          : Number(mapId) === Number(row.map_id)
            ? row.node_id
            : null
      at = await place(client, userId, mapId, nodeId)
    }
    const next = {
      title: v.title ?? row.title,
      document: v.document ?? row.document,
      stickers: v.stickers ?? row.stickers,
      paper: v.paper ?? row.paper,
      font: v.font ?? row.font,
    }
    const { rows: saved } = await client.query(
      `UPDATE learning_docs SET map_id=$3,node_id=$4,title=$5,document=$6::jsonb,stickers=$7::jsonb,
         paper=$8,font=$9,content=$10,version=version+$11,updated_at=${content ? 'NOW()' : 'updated_at'}
       WHERE id=$1 AND user_id=$2 RETURNING *`,
      [
        row.id,
        userId,
        at.map_id,
        at.node_id,
        next.title,
        JSON.stringify(next.document),
        JSON.stringify(next.stickers),
        next.paper,
        next.font,
        v.document ? documentText(next.document) : row.content,
        content ? 1 : 0,
      ],
    )
    return meta(saved[0])
  })
}

export async function deleteDoc(userId, docId) {
  const { rowCount } = await query('DELETE FROM learning_docs WHERE id=$1 AND user_id=$2', [
    positiveId(docId),
    userId,
  ])
  if (!rowCount) throw new ApiError(404, 'Document not found.', 'NOT_FOUND')
}

/** Everything the sidebar tree needs, in one request. */
export async function learningTree(userId) {
  const [{ rows: maps }, docs] = await Promise.all([
    query(
      'SELECT id,parent_id,title,color,topic,archived_at,position FROM learning_maps WHERE user_id=$1 ORDER BY position,id',
      [userId],
    ),
    listDocs(userId),
  ])
  const { rows: nodes } = await query('SELECT map_id,status FROM learning_nodes WHERE user_id=$1', [
    userId,
  ])
  // Percent per map including nested maps.
  const kids = new Map()
  for (const m of maps) {
    const p = m.parent_id == null ? null : Number(m.parent_id)
    if (!kids.has(p)) kids.set(p, [])
    kids.get(p).push(Number(m.id))
  }
  const own = new Map()
  for (const n of nodes) {
    const k = Number(n.map_id)
    const o = own.get(k) || { nodes: 0, mastered: 0 }
    o.nodes++
    if (n.status === 'mastered') o.mastered++
    own.set(k, o)
  }
  const total = new Map()
  const sum = (id, depth = 0) => {
    if (total.has(id)) return total.get(id)
    const o = { ...(own.get(id) || { nodes: 0, mastered: 0 }) }
    if (depth < 8)
      for (const c of kids.get(id) || []) {
        const s = sum(c, depth + 1)
        o.nodes += s.nodes
        o.mastered += s.mastered
      }
    total.set(id, o)
    return o
  }
  return {
    maps: maps.map((m) => {
      const s = sum(Number(m.id))
      return {
        id: Number(m.id),
        parent_id: m.parent_id == null ? null : Number(m.parent_id),
        title: m.title,
        color: m.color,
        topic: m.topic,
        archived_at: m.archived_at,
        nodes: s.nodes,
        percent: s.nodes ? Math.round((100 * s.mastered) / s.nodes) : 0,
      }
    }),
    docs,
  }
}

/** Maps, topics, dependencies and documents for the board graph. */
export async function learningGraph(userId) {
  const [maps, nodes, edges, docs] = await Promise.all([
    query(
      'SELECT id,parent_id,title,color,archived_at FROM learning_maps WHERE user_id=$1 ORDER BY position,id',
      [userId],
    ),
    query(
      'SELECT id,map_id,parent_id,kind,title,status FROM learning_nodes WHERE user_id=$1 ORDER BY position,id',
      [userId],
    ),
    query('SELECT id,map_id,from_id,to_id FROM learning_edges WHERE user_id=$1 ORDER BY id', [
      userId,
    ]),
    query('SELECT id,map_id,node_id,title FROM learning_docs WHERE user_id=$1 ORDER BY id', [
      userId,
    ]),
  ])
  const ints = (row, keys) => {
    const o = { ...row }
    for (const k of keys) o[k] = row[k] == null ? null : Number(row[k])
    return o
  }
  return {
    maps: maps.rows.map((r) => ints(r, ['id', 'parent_id'])),
    nodes: nodes.rows.map((r) => ints(r, ['id', 'map_id', 'parent_id'])),
    edges: edges.rows.map((r) => ints(r, ['id', 'map_id', 'from_id', 'to_id'])),
    docs: docs.rows.map((r) => ints(r, ['id', 'map_id', 'node_id'])),
  }
}
