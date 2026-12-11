-- Documents of the learning section: rich pages (Word-like) inside a learning map (folder)
-- or at the top level, optionally attached to one topic of that map.
CREATE TABLE IF NOT EXISTS learning_docs (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  map_id INTEGER NULL REFERENCES learning_maps(id) ON DELETE CASCADE,
  node_id INTEGER NULL REFERENCES learning_nodes(id) ON DELETE SET NULL,
  title VARCHAR(160) NOT NULL DEFAULT '',
  document JSONB NOT NULL DEFAULT '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  stickers JSONB NOT NULL DEFAULT '[]'::jsonb,
  paper TEXT NOT NULL DEFAULT 'plain' CHECK (paper IN ('plain','lined','grid','dots')),
  font TEXT NOT NULL DEFAULT 'sans' CHECK (font IN ('sans','serif','hand')),
  content TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_learning_docs_user ON learning_docs(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_learning_docs_map ON learning_docs(map_id);
CREATE INDEX IF NOT EXISTS idx_learning_docs_node ON learning_docs(node_id);
