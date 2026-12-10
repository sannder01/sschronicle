CREATE TABLE IF NOT EXISTS experiments (
 id SERIAL PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL DEFAULT '' CHECK (char_length(title)<=160),
 summary TEXT NOT NULL DEFAULT '' CHECK (char_length(summary)<=400),
 document JSONB NOT NULL DEFAULT '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
 content TEXT NOT NULL DEFAULT '',
 tags TEXT[] NOT NULL DEFAULT '{}',
 outcome TEXT NULL CHECK (outcome IN ('running','worked','failed','mixed')),
 status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
 slug TEXT UNIQUE NULL,
 reading_minutes INT NOT NULL DEFAULT 1,
 version INT NOT NULL DEFAULT 1,
 published_at TIMESTAMPTZ NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_experiments_user_updated ON experiments(user_id,updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_experiments_published ON experiments(published_at DESC,id DESC) WHERE status='published';
CREATE INDEX IF NOT EXISTS idx_experiments_tags ON experiments USING GIN(tags);
