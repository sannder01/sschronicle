import { createHash, randomBytes } from 'node:crypto'
import { query, transaction } from '../db'
import { ApiError } from '../api-error.js'
import { MAX_AGENTS, deviceName, shownState, stillHere } from './format.mjs'

const KEY_DAYS = 365
const MAX_DEVICES = 10
const sha256 = (value) => createHash('sha256').update(value).digest('hex')

/**
 * A key for one device. It has its own prefix and its own table, so the rest of the API and the
 * MCP server do not know it: it can only report statuses.
 */
export async function createDevice(userId, value) {
  const name = deviceName(value),
    key = 'co_' + randomBytes(32).toString('base64url'),
    id = 'dev_' + randomBytes(12).toString('hex')
  await transaction(async (client) => {
    // one creation at a time per account, so the limit holds under parallel requests
    await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId])
    await client.query('DELETE FROM office_devices WHERE user_id=$1 AND expires_at < NOW()', [
      userId,
    ])
    const { rows } = await client.query(
      'SELECT COUNT(*)::int AS n FROM office_devices WHERE user_id=$1',
      [userId],
    )
    if (rows[0].n >= MAX_DEVICES)
      throw new ApiError(409, `Up to ${MAX_DEVICES} devices.`, 'LIMIT_REACHED')
    await client.query(
      `INSERT INTO office_devices(id,user_id,name,key_hash,expires_at)
       VALUES($1,$2,$3,$4,NOW() + make_interval(days => $5))`,
      [id, userId, name, sha256(key), KEY_DAYS],
    )
  })
  return { id, name, key, days: KEY_DAYS }
}

export async function removeDevice(userId, id) {
  const { rowCount } = await query('DELETE FROM office_devices WHERE id=$1 AND user_id=$2', [
    String(id).slice(0, 40),
    userId,
  ])
  if (!rowCount) throw new ApiError(404, 'Device not found.', 'NOT_FOUND')
}

/** The device behind `Authorization: Bearer co_…`, or null. */
export async function deviceForKey(authorization) {
  const key = /^Bearer\s+(co_[\w-]{43})$/i.exec(authorization || '')?.[1]
  if (!key) return null
  const { rows } = await query(
    'SELECT id, user_id FROM office_devices WHERE key_hash=$1 AND expires_at > NOW()',
    [sha256(key)],
  )
  return rows[0] || null
}

export async function saveReport(deviceId, { reset, agents, gone }) {
  await transaction(async (client) => {
    const { rowCount } = await client.query(
      'UPDATE office_devices SET last_seen_at=NOW() WHERE id=$1',
      [deviceId],
    )
    // the owner disconnected the device a moment ago
    if (!rowCount) throw new ApiError(401, 'The key is invalid or expired.', 'UNAUTHORIZED')
    if (reset)
      await client.query(
        'DELETE FROM office_agents WHERE device_id=$1 AND NOT (agent_id = ANY($2))',
        [deviceId, agents.map((agent) => agent.id)],
      )
    else if (gone.length)
      await client.query('DELETE FROM office_agents WHERE device_id=$1 AND agent_id = ANY($2)', [
        deviceId,
        gone,
      ])
    for (const agent of agents)
      await client.query(
        `INSERT INTO office_agents(device_id,agent_id,ai,state,action) VALUES($1,$2,$3,$4,$5)
         ON CONFLICT (device_id,agent_id) DO UPDATE SET
           ai=EXCLUDED.ai, state=EXCLUDED.state, action=EXCLUDED.action, seen_at=NOW(),
           since=CASE WHEN office_agents.state=EXCLUDED.state THEN office_agents.since ELSE NOW() END`,
        [deviceId, agent.id, agent.ai, agent.state, agent.action],
      )
    // old statuses, and anything over the limit when a sender keeps inventing new ids
    await client.query(
      `DELETE FROM office_agents WHERE device_id=$1 AND (seen_at < NOW() - INTERVAL '1 day'
         OR agent_id NOT IN (SELECT agent_id FROM office_agents WHERE device_id=$1
                             ORDER BY seen_at DESC, agent_id LIMIT $2))`,
      [deviceId, MAX_AGENTS],
    )
  })
}

/** Statuses of devices that stopped reporting; called by the regular cron. */
export async function dropOldStatuses() {
  const { rowCount } = await query(
    "DELETE FROM office_agents WHERE seen_at < NOW() - INTERVAL '1 day'",
  )
  return rowCount
}

export async function officeOf(userId) {
  const devices = await query(
    `SELECT id,name,created_at,expires_at,last_seen_at FROM office_devices
     WHERE user_id=$1 AND expires_at > NOW() ORDER BY created_at`,
    [userId],
  )
  const agents = await query(
    `SELECT a.agent_id AS id, a.ai, a.state, a.action, a.since, a.seen_at, d.name AS device
     FROM office_agents a JOIN office_devices d ON d.id=a.device_id
     WHERE d.user_id=$1 AND d.expires_at > NOW()
     ORDER BY a.first_seen, a.agent_id`,
    [userId],
  )
  return {
    devices: devices.rows,
    agents: agents.rows
      .filter((agent) => stillHere(agent.state, agent.seen_at))
      .map(({ seen_at, ...agent }) => ({ ...agent, state: shownState(agent.state, agent.since) })),
  }
}
