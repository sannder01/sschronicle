-- "Brain": text files shared between AI agents on the user's computers, and the agent team.
-- A deleted file stays as a tombstone so other computers learn about the deletion.
CREATE TABLE IF NOT EXISTS brain_files (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  path VARCHAR(160) NOT NULL,
  content TEXT NOT NULL DEFAULT '' CHECK (char_length(content) <= 100000),
  version INTEGER NOT NULL DEFAULT 1,
  deleted BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by VARCHAR(60) NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, path)
);

CREATE TABLE IF NOT EXISTS brain_devices (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(60) NOT NULL,
  agent VARCHAR(30) NOT NULL DEFAULT 'claude',
  last_sync TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, name, agent)
);

CREATE TABLE IF NOT EXISTS brain_teams (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  document JSONB NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
