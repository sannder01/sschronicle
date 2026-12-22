# Learning maps (Concept Maps): contract

Section `/app/learning`. Users build learning maps: topics, subtopics and goals joined by
dependencies, with statuses and materials. Maps can nest (a map "AITU" contains maps for each
subject). An AI assistant (Groq, OpenAI-compatible API) proposes structure that the user reviews
before anything is saved.

All routes use `api()` from `lib/api.js` (session user, Origin check, private no-store headers,
`ApiError` codes). The user id always comes from the session. Every id from the client is
checked against `user_id` in SQL. Validation helpers: `lib/validation.js`.

## Tables (migration `migrations/010_learning.sql`)

```
learning_maps
  id SERIAL PK, user_id TEXT NOT NULL → users ON DELETE CASCADE
  parent_id INTEGER NULL → learning_maps(id) ON DELETE CASCADE   -- nesting, max depth 4 (root = 1)
  title VARCHAR(120) NOT NULL, description TEXT NOT NULL DEFAULT '' (≤2000)
  topic VARCHAR(80) NOT NULL DEFAULT '', color CHAR(7) NOT NULL DEFAULT '#5e5ce6'
  archived_at TIMESTAMPTZ NULL, position INTEGER NOT NULL DEFAULT 0
  created_at, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

learning_nodes
  id SERIAL PK, user_id, map_id → learning_maps ON DELETE CASCADE
  parent_id INTEGER NULL → learning_nodes(id) ON DELETE SET NULL  -- topic → subtopic tree, same map
  kind TEXT CHECK IN ('topic','subtopic','goal') DEFAULT 'topic'
  title VARCHAR(160) NOT NULL, description TEXT NOT NULL DEFAULT '' (≤4000, notes/learning goal)
  status TEXT CHECK IN ('not_started','learning','review','mastered') DEFAULT 'not_started'
  mastered_at TIMESTAMPTZ NULL      -- set when status becomes mastered via PATCH, cleared otherwise
  status_changed_at TIMESTAMPTZ NULL
  x REAL NULL, y REAL NULL, position INTEGER NOT NULL DEFAULT 0
  created_at, updated_at

learning_edges            -- dependency: from_id is a prerequisite of to_id
  id SERIAL PK, user_id, map_id → learning_maps ON DELETE CASCADE
  from_id, to_id → learning_nodes ON DELETE CASCADE, CHECK (from_id <> to_id), UNIQUE(from_id,to_id)
  created_at

learning_materials
  id SERIAL PK, user_id, node_id → learning_nodes ON DELETE CASCADE
  kind TEXT CHECK IN ('note','link'), title VARCHAR(160) NOT NULL
  url VARCHAR(2000) NULL (http/https only, required for link), body TEXT NOT NULL DEFAULT '' (≤4000)
  position INTEGER NOT NULL DEFAULT 0, created_at
```

Indexes on user_id, map_id, node_id, parent_id. Limits per user: 200 maps, 500 nodes per map,
1000 edges per map, 30 materials per node (400 `LIMIT_REACHED`).

## Stats object (same shape everywhere)

```
stats: { nodes, mastered, learning, review, not_started, percent,   // percent = round(100*mastered/nodes), 0 if empty
         goals, goals_done, last_activity }                          // goals = kind 'goal'; last_activity = max(status_changed_at, updated_at) or null
```

Stats of a map include its nested maps (whole subtree).

## Routes

| Method & path                            | Body                                                                                                        | Response                                                                                                                                                                                                                                                  |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET `/api/learning/maps`                 | —                                                                                                           | `[map + {stats, own_stats}]` all maps of the user incl. archived (`archived_at`), ordered by position, id                                                                                                                                                 |
| POST `/api/learning/maps`                | `{title, description?, topic?, color?, parent_id?}`                                                         | map, 201                                                                                                                                                                                                                                                  |
| GET `/api/learning/maps/:id`             | —                                                                                                           | `{map:{...,stats}, breadcrumbs:[{id,title}] (root → this map, incl. this), children:[map+stats], nodes:[...], edges:[...], materials:[...]}`                                                                                                              |
| PATCH `/api/learning/maps/:id`           | `{title?, description?, topic?, color?, archived?: boolean, parent_id?: id\|null}`                          | map (cycle/depth checked)                                                                                                                                                                                                                                 |
| DELETE `/api/learning/maps/:id`          | —                                                                                                           | `{ok:true}` deletes map with nested maps and all content                                                                                                                                                                                                  |
| POST `/api/learning/maps/:id/nodes`      | `{kind?, title, description?, status?, parent_id?, x?, y?}`                                                 | node, 201                                                                                                                                                                                                                                                 |
| PATCH `/api/learning/nodes/:id`          | `{kind?, title?, description?, status?, parent_id?, x?, y?}`                                                | node                                                                                                                                                                                                                                                      |
| DELETE `/api/learning/nodes/:id`         | —                                                                                                           | `{ok:true}`; children move up to the deleted node's parent                                                                                                                                                                                                |
| PUT `/api/learning/maps/:id/positions`   | `{positions:[{id,x,y}]}` ≤500                                                                               | `{ok:true}`                                                                                                                                                                                                                                               |
| POST `/api/learning/maps/:id/edges`      | `{from_id, to_id}` both nodes of this map                                                                   | edge, 201; 400 `CYCLE` if it would make a dependency cycle; 409 `DUPLICATE`                                                                                                                                                                               |
| DELETE `/api/learning/edges/:id`         | —                                                                                                           | `{ok:true}`                                                                                                                                                                                                                                               |
| POST `/api/learning/nodes/:id/materials` | `{kind, title, url?, body?}`                                                                                | material, 201                                                                                                                                                                                                                                             |
| PATCH `/api/learning/materials/:id`      | `{title?, url?, body?}`                                                                                     | material                                                                                                                                                                                                                                                  |
| DELETE `/api/learning/materials/:id`     | —                                                                                                           | `{ok:true}`                                                                                                                                                                                                                                               |
| POST `/api/learning/maps/:id/apply`      | `{nodes:[{ref, kind, title, description?, parent_ref?}], edges:[{from_ref, to_ref}]}` ≤60 nodes, ≤120 edges | `{nodes:[created], edges:[created]}` 201, one transaction. A ref is `"new:<key>"` for a node in this request or `"id:<n>"` for an existing node of this map. New nodes are laid out below existing ones. Edges that would cycle or duplicate are skipped. |
| GET `/api/learning/summary`              | —                                                                                                           | `{maps, nodes, mastered, percent, goals, goals_done, active_7d, xp, next:[{map_id, map_title, node_id, node_title, status}] (≤3)}` active (non-archived) maps only; `active_7d` = nodes whose status changed in the last 7 days                           |
| GET `/api/learning/assistant`            | —                                                                                                           | `{available: boolean, model}`                                                                                                                                                                                                                             |
| POST `/api/learning/assistant`           | `{mode, map_id?, node_id?, topic?, goal?, level?}`                                                          | `{suggestion:{summary, nodes:[{ref, kind, title, description, parent_ref}], edges:[{from_ref,to_ref}]}}`                                                                                                                                                  |

Assistant modes: `structure` (new map structure from topic+goal), `route` (ordered learning route:
edges between existing nodes), `dependencies` (edges between existing nodes), `breakdown` (split
`node_id` into subtopics), `questions` (goals/questions for `node_id`), `improve` (additions to an
existing map). In suggestions existing nodes are referenced as `id:<n>`, new ones as `new:<key>`.
The server sends the model only the map title/topic/description, node ids, kinds, titles and
statuses (and the user's `topic/goal/level` text, ≤500 chars each). Nothing else from the account.
The server validates the model output (refs, kinds, lengths, ≤40 nodes, ≤80 edges, drops unknown
refs). Errors: 503 `AI_NOT_CONFIGURED` (no key), 504 `AI_TIMEOUT` (25 s), 502 `AI_BAD_RESPONSE`,
429 `RATE_LIMITED` (20 requests per hour per user via `lib/rate-limit.js`).

## Next step rule (`lib/learning-shape.mjs`, shared by server and client)

A node is _available_ when every prerequisite (incoming edge `from_id`) is mastered. The
recommended next step is the first not-mastered available node by: status `learning` first, then
`review`, then `not_started`; ties by dependency order (topological), then `position`, then id.
Exports: `nextSteps(nodes, edges, limit)`, `mapStats(nodes)`, `wouldCreateCycle(edges, from, to)`,
`topoOrder(nodes, edges)`, `nodeTree(nodes)` (depth-first with `depth`).

## XP

A mastered node gives 30 XP when `mastered_at` is set (only by changing status to mastered after
creation; nodes created or applied as mastered give nothing). Computed from saved data in
`lib/profile.js` like the other XP sources, so undoing or deleting reduces it and repeats do not
inflate it. Profile stats gain `learning_mastered`.

## Environment

```
GROQ_API_KEY=      # server only; empty = assistant disabled, the rest of the section works
GROQ_MODEL=openai/gpt-oss-120b   # optional
```

## Backend notes

- `own_stats` on the map list uses the same stats shape as `stats`, restricted to that map's nodes.
- Applying suggestions inserts new nodes with `not_started`; unresolved or cyclic parent references fail the transaction. Duplicate, cyclic, and over-limit dependency edges are skipped.
- Map depth is counted with roots at level 1, and moving a map checks the full descendant height.

## Documents (migration `migrations/015_learning_docs.sql`)

Word-like pages in the learning section. A document lives in a map (shown as a folder in the
section's tree) or at the top level (`map_id` null), and may be attached to one topic of that
map (`node_id`). Code: `lib/learning-docs.js`, shared whitelist `lib/learning-docs/format.mjs`,
editor `components/learning/docs/`.

```
learning_docs
  id SERIAL PK, user_id → users ON DELETE CASCADE
  map_id → learning_maps ON DELETE CASCADE (NULL = top level)
  node_id → learning_nodes ON DELETE SET NULL (must be in map_id)
  title VARCHAR(160), document JSONB (Tiptap), stickers JSONB, paper plain|lined|grid|dots,
  font sans|serif|hand, content TEXT (plain text for search), version INT, position INT, timestamps
```

| Method & path                   | Body                                                                                  | Response                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| GET `/api/learning/docs?q=`     | —                                                                                     | `[doc meta + excerpt]`, `q` searches title and text                                                                                            |
| POST `/api/learning/docs`       | `{title?, map_id?, node_id?, document?, stickers?, paper?, font?}`                    | full doc, 201 (≤500 per user, body ≤4.6 MB)                                                                                                    |
| GET `/api/learning/docs/:id`    | —                                                                                     | full doc + `breadcrumbs:[{id,title,color}]` + `node:{id,title,status}\|null`                                                                   |
| PATCH `/api/learning/docs/:id`  | `{version, title?, document?, stickers?, paper?, font?}` and/or `{map_id?, node_id?}` | doc meta. Content changes need the current `version` and bump it (409 `VERSION_CONFLICT` with `current`); moving needs no version and keeps it |
| DELETE `/api/learning/docs/:id` | —                                                                                     | `{ok:true}`                                                                                                                                    |
| GET `/api/learning/tree`        | —                                                                                     | `{maps:[{id,parent_id,title,color,topic,archived_at,nodes,percent}], docs:[meta]}` for the sidebar                                             |
| GET `/api/learning/graph`       | —                                                                                     | `{maps, nodes, edges, docs}` for the board's "Learning" view                                                                                   |

The document is sanitized on save (and in the browser before sending): only known node types,
marks and attributes survive; links are http/https/mailto; pictures are `data:image/(jpeg|png|webp|gif)`
only (≤30 per document, ≤460k characters each); colours are normalised to `#rrggbb`; unknown wrappers
keep their text. Stickers: ≤40, `note` (x 0–1 of the sheet width, y px, w 120–420, colour, text ≤600)
or `stamp` (emoji, size 24–160). Word import (.docx ≤15 MB) runs in the browser with mammoth and goes
through the same schema and sanitizer.

## Subject states (migration `migrations/016_learning_subjects.sql`)

A plain self-assessed list on the learning home page ("Как дела по предметам"), not tied to maps.
Table `learning_subjects`: `id`, `user_id`, `title` (1–120), `state` (`ok` | `improve` | `bad`),
`note` (0–300), `created_at`, `updated_at`. At most 100 per user (`409 LIMIT_REACHED`).
Listed in creation order. Code: `lib/learning-subjects.js`, `components/learning/SubjectStates.js`.

| Route                               | Body                            | Result                            |
| ----------------------------------- | ------------------------------- | --------------------------------- |
| `GET /api/learning/subjects`        | —                               | array                             |
| `POST /api/learning/subjects`       | `{title, state?, note?}`        | `201` subject                     |
| `PATCH /api/learning/subjects/:id`  | any of `title`, `state`, `note` | subject; `404` if not the owner's |
| `DELETE /api/learning/subjects/:id` | —                               | `{ok:true}`                       |

The UI deletes after 5 s so the toast's "Вернуть" (Undo) can cancel it; leaving the page sends
pending deletions at once.

The document editor's dark sheet is a per-device viewing preference (`localStorage`
`chronicle.doc.dark`), not stored with the document; printing always uses the light sheet.

## Exams and study cards (migration `migrations/028_exams.sql`)

`exams`: title, optional `exam_date`, optional `map_id`. `study_cards`: question (500), answer
(2000) and the state of spaced repetition (`interval_days`, `ease`, `reps`, `lapses`, `due_on`;
`due_on` is NULL until the first answer). Limits: 50 exams, 500 cards per exam, 50 cards a request.

| Route | What |
| --- | --- |
| `GET/POST /api/learning/exams` | list / create `{title, exam_date, map_id}` |
| `GET/PATCH/DELETE /api/learning/exams/{id}` | the exam with `list` (all cards) and `queue` (ids for today) |
| `POST /api/learning/exams/{id}/cards` | `{cards: [{question, answer}], doc_id}` → `{added, skipped}`; a question the exam has is skipped |
| `POST /api/learning/exams/{id}/generate` | `{doc_id, part}` → `{cards, part, parts}`; suggestions only, nothing is saved |
| `PATCH/DELETE /api/learning/cards/{id}` | edit / delete a card |
| `POST /api/learning/cards/{id}/review` | `{grade: again, hard, good or easy}` |

Every exam carries `days_left`, `cards`, `known`, `due` (left for today) and `new_today`. A day
takes 20 new cards, or more when the exam is too close for that pace. Scheduling is
`lib/review.js`, shared by server and client: with an exam ahead no gap is longer than half of the
days left. Home (`/api/hub` → `reviews`) and the morning summary count only exams that are not over.
