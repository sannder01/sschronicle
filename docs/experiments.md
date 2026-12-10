# Experiments

Experiments are private drafts and published, Habr-like articles. Private routes use the authenticated session owner. `GET/POST /api/experiments` list or create; `GET/PATCH/DELETE /api/experiments/:id` read, update with optimistic `version`, or delete. A published item gets a stable slug and publication timestamp; unpublishing keeps both. Documents are a validated Tiptap JSON subset. Tags are normalized and capped at five.

List items contain `id`, `title`, `summary`, `excerpt`, `tags`, `outcome`, `status`, `slug`, `reading_minutes`, `version`, `published_at`, `created_at`, and `updated_at`. Details add `document`. Create accepts optional `title`, `summary`, `tags`, `outcome`, and `document`, always producing a draft at version 1. Patch requires `version` and accepts those fields plus `status` (`draft` or `published`). A stale version returns 409 `VERSION_CONFLICT` and the current experiment. Validation codes include `VERSION_REQUIRED`, `INVALID_TITLE`, `INVALID_SUMMARY`, `INVALID_TAGS`, `INVALID_OUTCOME`, `INVALID_STATUS`, `INVALID_DOCUMENT`, and `EMPTY_EXPERIMENT`; missing or foreign records return 404 `NOT_FOUND`.

The document root is a Tiptap `doc`. Supported nodes are paragraphs, headings (levels 1–3), bullet and ordered lists, list items, blockquotes, code blocks, horizontal rules, images, hard breaks, and text. Supported text marks are bold, italic, strike, underline, code, and safe HTTP(S)/mailto links. Images are limited to six embedded JPEG, PNG, or WebP data URLs. Document limits are 20 levels, 5000 nodes, and 100000 text characters. `content` is derived plain text; reading time uses 200 words per minute plus about 12 seconds per image.

Private list filters are `status`, `tag`, and `q`; search covers title, summary, and extracted content. `outcome` is one of `running`, `worked`, `failed`, or `mixed`, and may be cleared with `null`.

Public read-only routes are `GET /api/lab`, `GET /api/lab/:slug`, and `GET /api/lab/tags`. Public responses never contain owner identifiers, email, or drafts. Listing uses newest-first keyset pagination and an opaque `next_cursor`.

Public list items contain `slug`, `title`, `summary`, `excerpt`, `tags`, `outcome`, `reading_minutes`, `published_at`, `updated_at`, and `author` (`name`, `avatar_id`, `image`). Detail adds `document`. The public list accepts `tag`, `q`, `cursor`, and `limit` (clamped to 1–50). Invalid cursors start at the first page. Tags return `{ tag, count }` records.

`GET /api/hub` returns timezone-local daily summaries for tasks, habits, challenges, schedule, learning, notes, diary, and experiments. Individual sections can be `null` when their query fails.
