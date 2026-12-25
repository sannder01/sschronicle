// What a status may contain. Everything outside these lists is dropped, so a mistake in a sender
// can never put a file name, a prompt or a chat title into the database.
import { ApiError } from '../api-error.js'

export const AIS = ['claude', 'codex', 'gemini', 'other']
export const STATES = ['working', 'waiting', 'idle']
export const ACTIONS = ['think', 'read', 'write', 'run', 'web', 'team']
export const MAX_AGENTS = 40

const MINUTE = 60000
// a finished turn becomes a rest after five minutes
const REST_AFTER = 5 * MINUTE
// Only changes are sent, so one long command is silent too: a busy agent is trusted for longer.
const GONE_AFTER = 30 * MINUTE
const BUSY_GONE_AFTER = 180 * MINUTE

const AGENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** { reset, agents: [{ id, ai, state, action }], gone: [id] } with nothing else in it. */
export function officeReport(body) {
  const list = Array.isArray(body?.agents) ? body.agents : null
  if (!list) throw new ApiError(400, 'agents must be a list.', 'VALIDATION_ERROR')
  if (list.length > MAX_AGENTS)
    throw new ApiError(400, `Up to ${MAX_AGENTS} agents at once.`, 'VALIDATION_ERROR')
  const agents = new Map(),
    gone = new Set()
  for (const item of list) {
    if (typeof item?.id !== 'string' || !AGENT_ID.test(item.id))
      throw new ApiError(400, 'Agent id must be a random UUID.', 'VALIDATION_ERROR')
    agents.delete(item.id)
    gone.delete(item.id)
    if (item.state === 'gone') {
      gone.add(item.id)
      continue
    }
    if (!STATES.includes(item.state)) throw new ApiError(400, 'Unknown state.', 'VALIDATION_ERROR')
    agents.set(item.id, {
      id: item.id,
      ai: AIS.includes(item.ai) ? item.ai : 'other',
      state: item.state,
      action: item.state === 'working' && ACTIONS.includes(item.action) ? item.action : null,
    })
  }
  return { reset: body.reset === true, agents: [...agents.values()], gone: [...gone] }
}

/** The state to show: nobody waits for an answer forever. */
export const shownState = (state, since, now = Date.now()) =>
  state === 'waiting' && now - new Date(since).getTime() > REST_AFTER ? 'idle' : state

/** Whether an agent last heard of at seenAt is still in the office. */
export const stillHere = (state, seenAt, now = Date.now()) =>
  now - new Date(seenAt).getTime() < (state === 'working' ? BUSY_GONE_AFTER : GONE_AFTER)

export function deviceName(value) {
  // control and invisible formatting characters could disguise a name in the list
  const name =
    typeof value === 'string'
      ? value
          .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : ''
  if (!name || [...name].length > 40)
    throw new ApiError(400, 'Device name: 1 to 40 characters.', 'VALIDATION_ERROR')
  return name
}
