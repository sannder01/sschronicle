// "Brain" tools for the MCP server: ChatGPT, Gemini and other AI apps without the sync script
// read and write the same shared files.
import { ApiError } from '../api-error.js'
import { getBrain, readBrainPath, saveBrainFile } from '../brain/server.js'
import { assertCanSync } from '../brain/format.mjs'

const path = {
  type: 'string',
  minLength: 1,
  maxLength: 160,
  description: 'Relative path ending in .md, .txt or .json, e.g. team.md or web/libraries.md',
}
const ann = (readOnly) => ({
  readOnlyHint: readOnly,
  destructiveHint: false,
  idempotentHint: readOnly,
  openWorldHint: false,
})

export const brainTools = [
  {
    name: 'brain_list',
    description:
      'List the files of the user’s Brain: memory shared between their AI agents and computers. team.md says which agent does what.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: ann(true),
  },
  {
    name: 'brain_read',
    description: 'Read one Brain file by path. Returns its content and version.',
    inputSchema: {
      type: 'object',
      properties: { path },
      required: ['path'],
      additionalProperties: false,
    },
    annotations: ann(true),
  },
  {
    name: 'brain_write',
    description:
      'Create (base_version 0) or replace a Brain file. To update, read it first and pass its version. Never put passwords or keys here. team.md is generated and cannot be written.',
    inputSchema: {
      type: 'object',
      properties: {
        path,
        content: { type: 'string', maxLength: 100000 },
        base_version: { type: 'integer', minimum: 0 },
        author: { type: 'string', maxLength: 60, description: 'Who writes, e.g. Gemini' },
      },
      required: ['path', 'content', 'base_version'],
      additionalProperties: false,
    },
    annotations: ann(false),
  },
]
export const BRAIN_TOOL_NAMES = new Set(brainTools.map((t) => t.name))

export async function runBrainTool(userId, name, args = {}, { canSync = false, allow } = {}) {
  if (!args || typeof args !== 'object' || Array.isArray(args))
    throw new ApiError(400, 'Arguments must be an object', 'INVALID_ARGUMENT')
  if (name === 'brain_list') return getBrain(userId, allow)
  if (name === 'brain_read') return readBrainPath(userId, args.path, allow)
  if (name === 'brain_write') {
    assertCanSync(canSync)
    return saveBrainFile(userId, { ...args, device: args.author || 'AI' }, allow)
  }
  throw new ApiError(400, 'Unknown tool', 'INVALID_ARGUMENT')
}
