# Chronicle for AI apps (MCP)

## Built-in MCP server (recommended)

`https://<site>/api/mcp` is a Model Context Protocol server (Streamable HTTP, stateless JSON
responses) with OAuth 2.1. Any MCP client that supports OAuth connects to it directly:
ChatGPT / Codex (developer mode connectors, `codex mcp add chronicle --url …`), Claude
(custom connectors, `claude mcp add --transport http chronicle …`).

- Discovery: `/.well-known/oauth-protected-resource` (RFC 9728) and
  `/.well-known/oauth-authorization-server` (RFC 8414). A request without a token gets
  `401` with `WWW-Authenticate: Bearer resource_metadata=…`.
- `POST /api/oauth/register`: dynamic client registration (RFC 7591), public clients only,
  https redirect URIs (http only for loopback), 20 registrations per IP per hour.
- `/oauth/authorize`: the user signs in with Google if needed and approves the app. PKCE
  S256 is required; codes are single-use (burnt even by a failed attempt) and live 5 min.
- `POST /api/oauth/token`: `authorization_code` and `refresh_token`. Access tokens 1 h,
  refresh tokens 60 days, rotated on every refresh (the old pair stops working).
  `POST /api/oauth/revoke` (RFC 7009).
- Only SHA-256 hashes of codes and tokens are stored (migration 019). Profile → «ИИ-приложения»
  lists approved apps and disconnects them immediately.
- Tools are the same as below (`lib/integrations/chronicle.mjs`), run for the approved user;
  `link_account` is not offered because OAuth already identifies the user. 120 calls/min.

No secrets have to be configured for this path.

Personal keys (Profile → «ИИ-приложения» → «Создать ключ»): a ready prompt with
`Authorization: Bearer ck_…` that an agent (Claude Code, Codex…) uses to configure itself
without a browser step. Shown once, hashed, 1 year, optional read-only scope (only tools with
`readOnlyHint`), max 20 per user, disconnected like any app (migration 020). The other button
copies a prompt without a key: the agent adds the server and the user approves via OAuth.

CLAUDE.md (the note) and Brain are pulled by the user's computers, so changing them is a separate
permission (`oauth_tokens.can_sync`, migration 031): the box «Ключ для моего компьютера» when a key
is made, or the box on the approval screen. Without it these are readable, and writes answer 403
`SYNC_NOT_ALLOWED`. The sync script (scripts/chronicle-sync.mjs) needs a key with that box ticked.

### Sections

Every connection has a list of sections (`oauth_tokens.sections`, migration 032, `lib/sections.mjs`):
tasks, schedule, habits, notes, learning, lab, brain, diary and `me` (the folder `me/` of Brain). The
user ticks them on the approval screen, when a key is made, and later in Profile → «ИИ-приложения» →
«Доступ»; a change applies to the next request. The diary and `me` start unticked. A closed section
answers 403 `SECTION_CLOSED`, its MCP tools are not listed. **A new API route must be added to `RULES`
in `lib/sections.mjs`: a route that is not there is open only to connections with every section.**

### Files the computers pull

`scripts/chronicle-sync.mjs` signs CLAUDE.md and Brain files with a key that stays on the user's
computers (`~/.claude/chronicle-sign.key`, copied to a second computer by hand). The site only keeps
the signatures (`computer_signatures`, `/api/brain/signatures`). A text without a valid one, which
includes everything edited on the site and `team.md`, waits in `~/.claude/chronicle-waiting` until
the user says yes: `node chronicle-sync.mjs approve <code>`. `resolve` and `resolve-brain <path>` put
the computer's version back on the site.

### Full control

Besides tasks/notes/folders, the MCP server offers the timetable tools (`list_timetable`,
`add_classes`, `update_class`, `delete_classes`, lib/integrations/timetable-tools.js) and
`api_guide` / `api_get` / `api_call` (lib/integrations/api-tools.js): they call the site's
own REST API with the caller's token, so an AI can do almost everything the web app does.
`lib/api.js` accepts `Authorization: Bearer ca_…|ck_…` on every `api()` route (no CSRF check
for tokens), refuses account-level routes for tokens (sign-in, OAuth, MCP, account deletion,
AI apps/keys, AI provider keys, sessions, Telegram, cron) and limits read-only keys to GET.

## Legacy ChatGPT bridge (link code)


The private Chronicle plugin exposes eleven MCP tools for tasks, notes and folders.
Its Site-hosted MCP transport calls `POST /api/chatgpt` on the existing Railway
Chronicle service. The endpoint is disabled unless `CHRONICLE_BRIDGE_TOKEN` is set.

Railway variables:

- `DATABASE_URL`: reference to the existing Postgres service's `DATABASE_URL`.
- `DATABASE_SSL=false`: internal Railway private-network database connection.
- `CHRONICLE_BRIDGE_TOKEN`: random server-to-server secret, matching the Site.

The Site stores `CHRONICLE_BRIDGE_URL` and `CHRONICLE_BRIDGE_TOKEN` as runtime
secrets. It must remain private. It requires verified ChatGPT identity and passes
only that identity's email; tools cannot select a different user or email.

Access is opt-in per account. A matching Chronicle email alone grants nothing:
the user opens Profile → ChatGPT, creates a one-time code (10 minutes, stored as
a SHA-256 hash) and gives it to ChatGPT, which calls `link_account`. The bridge
then stores the verified email in `chatgpt_links` and every later call resolves
the user through that table. Disconnecting in the profile removes the link
immediately. A leaked bridge token therefore reaches only linked accounts, not
every Chronicle user.

Requests are rate limited to 60 per minute per verified email using the
`rate_limits` table, so the limit holds across all serverless instances.
Migration `005_chatgpt_links_rate_limits.sql` creates both tables.

`lib/integrations/chronicle.mjs` contains schemas, validation and domain logic.
The Site keeps a matching copy for tool discovery. No schema migration is added.
Existing web endpoints and authentication are unchanged. Vercel may deploy the
new route with this repository, but it remains disabled there unless explicitly
configured with the bridge token.

Task writes require a current `updated_at`; note edits require the current
version. Note metadata edits preserve rich documents; a supplied text content
replaces the document with plain-text paragraphs. Notes can be trashed/restored;
permanent note and folder deletion are not exposed. Do not automatically repeat
writes after a network timeout. API responses must be checked before claiming
that data was saved.

Tests: `npm test`; build: `npm run build`.
