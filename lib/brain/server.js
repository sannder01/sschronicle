// "Brain": text files that AI agents on different computers keep in sync, and the agent team.
import { query, transaction } from '../db.js'
import { ApiError } from '../api-error.js'
import { positiveId } from '../validation.js'
import { access } from '../sections.mjs'
import {
  APPS,
  DEFAULT_TEAM,
  TEAM_FILE,
  brainContent,
  brainPath,
  isPersonal,
  label,
  teamDocument,
  teamMarkdown,
} from './format.mjs'

const FILE_LIMIT = 200
const DEVICE_LIMIT = 20
const META = 'id,path,version,deleted,updated_by,updated_at,char_length(content) AS size'

const lockUser = (client, userId) =>
  client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId])

const version = (value, field) => {
  if (!Number.isInteger(value) || value < 0 || value > 2147483647)
    throw new ApiError(400, `Invalid ${field}.`, 'VALIDATION_ERROR')
  return value
}

function conflict(file) {
  return new ApiError(409, 'The file changed on another device.', 'VERSION_CONFLICT', {
    file: { path: file.path, version: file.version, deleted: file.deleted, content: file.content },
  })
}

function refuseTeamFile(path) {
  if (path.toLowerCase() === TEAM_FILE)
    throw new ApiError(
      403,
      'team.md is made from the agent scheme. Change the scheme instead.',
      'GENERATED_FILE',
    )
}

// Every function below takes `allow`, the caller's sections: the folder me/ is a section of its own.
const everything = access()
const needPath = (allow, path) => {
  if (isPersonal(path)) allow.need('me')
}

export async function getBrain(userId, allow = everything) {
  const [files, devices, note, team] = await Promise.all([
    query(`SELECT ${META} FROM brain_files WHERE user_id=$1 AND NOT deleted ORDER BY path`, [
      userId,
    ]),
    query(
      'SELECT name,agent,last_sync FROM brain_devices WHERE user_id=$1 ORDER BY last_sync DESC',
      [userId],
    ),
    // CLAUDE.md keeps living in Notes: the older sync script on other computers looks there
    query(
      `SELECT id,version,updated_at,char_length(content) AS size FROM notes
       WHERE user_id=$1 AND deleted_at IS NULL AND title='CLAUDE.md'
       ORDER BY updated_at DESC,id DESC LIMIT 1`,
      [userId],
    ),
    getTeam(userId),
  ])
  // an AI counts as active when at least one of its agents is
  const apps = new Map()
  for (const agent of team.document.agents)
    apps.set(agent.app, Boolean(apps.get(agent.app)) || agent.enabled)
  return {
    files: files.rows.filter((file) => allow.may('me') || !isPersonal(file.path)),
    devices: devices.rows,
    claude_md: (allow.may('notes') && note.rows[0]) || null,
    apps: [...apps].map(([app, enabled]) => ({ app, enabled })),
  }
}

export async function getBrainFile(userId, id, allow = everything) {
  const { rows } = await query(
    `SELECT ${META},content FROM brain_files WHERE id=$1 AND user_id=$2 AND NOT deleted`,
    [positiveId(id), userId],
  )
  if (!rows[0]) throw new ApiError(404, 'File not found.', 'NOT_FOUND')
  needPath(allow, rows[0].path)
  return rows[0]
}

export async function readBrainPath(userId, value, allow = everything) {
  const path = brainPath(value)
  needPath(allow, path)
  const { rows } = await query(
    `SELECT ${META},content FROM brain_files WHERE path=$1 AND user_id=$2 AND NOT deleted`,
    [path, userId],
  )
  if (!rows[0]) throw new ApiError(404, 'File not found.', 'NOT_FOUND')
  return rows[0]
}

/** Creates (base_version 0) or updates a file; a newer copy on the site is a 409 with that copy. */
export async function saveBrainFile(userId, body, allow = everything) {
  const path = brainPath(body.path)
  needPath(allow, path)
  refuseTeamFile(path)
  const content = brainContent(body.content)
  const base = version(body.base_version, 'base_version')
  const by = label(body.device ?? '', 'device', 60)
  return transaction(async (client) => {
    await lockUser(client, userId)
    // Windows folders ignore letter case, so two paths may not differ by case alone
    const { rows } = await client.query(
      'SELECT * FROM brain_files WHERE user_id=$1 AND lower(path)=lower($2) ORDER BY deleted,id',
      [userId, path],
    )
    const current = rows.find((file) => file.path === path)
    if (rows.some((file) => file.path !== path && !file.deleted))
      throw new ApiError(400, 'A file with this name already exists.', 'VALIDATION_ERROR')
    if (!current) {
      const { rows: count } = await client.query(
        'SELECT COUNT(*)::int AS count FROM brain_files WHERE user_id=$1 AND NOT deleted',
        [userId],
      )
      if (count[0].count >= FILE_LIMIT)
        throw new ApiError(400, `At most ${FILE_LIMIT} files.`, 'LIMIT_REACHED')
      const created = await client.query(
        `INSERT INTO brain_files(user_id,path,content,updated_by) VALUES($1,$2,$3,$4) RETURNING ${META}`,
        [userId, path, content, by],
      )
      return created.rows[0]
    }
    if (!current.deleted && current.content === content) {
      const same = await client.query(`SELECT ${META} FROM brain_files WHERE id=$1`, [current.id])
      return same.rows[0]
    }
    // a deleted file may be made again from scratch
    if (current.version !== base && !(current.deleted && base === 0)) throw conflict(current)
    const saved = await client.query(
      `UPDATE brain_files SET content=$1,updated_by=$2,deleted=FALSE,version=version+1,updated_at=NOW()
       WHERE id=$3 RETURNING ${META}`,
      [content, by, current.id],
    )
    return saved.rows[0]
  })
}

export async function deleteBrainFile(userId, idValue, baseVersion, allow = everything) {
  const id = positiveId(idValue)
  const base = version(Number(baseVersion), 'version')
  return transaction(async (client) => {
    const { rows } = await client.query(
      'SELECT * FROM brain_files WHERE id=$1 AND user_id=$2 AND NOT deleted FOR UPDATE',
      [id, userId],
    )
    if (!rows[0]) throw new ApiError(404, 'File not found.', 'NOT_FOUND')
    needPath(allow, rows[0].path)
    refuseTeamFile(rows[0].path)
    if (rows[0].version !== base) throw conflict(rows[0])
    await client.query(
      "UPDATE brain_files SET deleted=TRUE,content='',version=version+1,updated_at=NOW() WHERE id=$1",
      [id],
    )
    return { ok: true, version: base + 1 }
  })
}

/**
 * One request for a whole computer: it sends the versions it has and gets back only the files
 * that differ, deletions included.
 */
export async function syncBrain(userId, body, allow = everything) {
  const device = label(body.device, 'device', 60, 1)
  const agent = label(body.agent ?? 'claude', 'agent', 30, 1)
  if (!Object.hasOwn(APPS, agent)) throw new ApiError(400, 'Invalid agent.', 'VALIDATION_ERROR')
  const known = body.known
  if (!known || typeof known !== 'object' || Array.isArray(known))
    throw new ApiError(400, 'Invalid known.', 'VALIDATION_ERROR')
  const { rows } = await query(
    'SELECT id,path,version,deleted,content FROM brain_files WHERE user_id=$1 ORDER BY path',
    [userId],
  )
  await query(
    `INSERT INTO brain_devices(user_id,name,agent) VALUES($1,$2,$3)
     ON CONFLICT(user_id,name,agent) DO UPDATE SET last_sync=NOW()`,
    [userId, device, agent],
  )
  await query(
    `DELETE FROM brain_devices WHERE user_id=$1 AND (name,agent) NOT IN
       (SELECT name,agent FROM brain_devices WHERE user_id=$1 ORDER BY last_sync DESC LIMIT ${DEVICE_LIMIT})`,
    [userId],
  )
  return {
    files: rows
      .filter((file) => allow.may('me') || !isPersonal(file.path))
      .filter((file) =>
        Object.hasOwn(known, file.path) ? known[file.path] !== file.version : !file.deleted,
      )
      .map((file) => (file.deleted ? { ...file, content: undefined } : file)),
  }
}

export async function getTeam(userId) {
  const { rows } = await query('SELECT document,version FROM brain_teams WHERE user_id=$1', [
    userId,
  ])
  return rows[0] ?? { document: DEFAULT_TEAM, version: 0 }
}

/** Saves the scheme and writes team.md in the same transaction, so agents never see them apart. */
export async function saveTeam(userId, body) {
  const document = teamDocument(body.document)
  const base = version(body.version, 'version')
  return transaction(async (client) => {
    await lockUser(client, userId)
    const { rows } = await client.query(
      'SELECT document,version FROM brain_teams WHERE user_id=$1',
      [userId],
    )
    if ((rows[0]?.version ?? 0) !== base)
      throw new ApiError(409, 'The team changed in another tab.', 'VERSION_CONFLICT', {
        team: rows[0],
      })
    const saved = await client.query(
      `INSERT INTO brain_teams(user_id,document) VALUES($1,$2::jsonb)
       ON CONFLICT(user_id) DO UPDATE SET document=EXCLUDED.document,version=brain_teams.version+1,updated_at=NOW()
       RETURNING document,version`,
      [userId, JSON.stringify(document)],
    )
    await client.query(
      `INSERT INTO brain_files(user_id,path,content,updated_by) VALUES($1,$2,$3,'Chronicle')
       ON CONFLICT(user_id,path) DO UPDATE SET content=EXCLUDED.content,updated_by='Chronicle',
         deleted=FALSE,version=brain_files.version+1,updated_at=NOW()
       WHERE brain_files.content<>EXCLUDED.content OR brain_files.deleted`,
      [userId, TEAM_FILE, teamMarkdown(document)],
    )
    return saved.rows[0]
  })
}
