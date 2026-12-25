-- Sections of Chronicle a connected app may use (lib/sections.mjs). NULL: connected before this
-- choice existed.
ALTER TABLE oauth_codes ADD COLUMN IF NOT EXISTS sections TEXT[];
ALTER TABLE oauth_tokens ADD COLUMN IF NOT EXISTS sections TEXT[];

-- A device stops getting notifications when its session ends.
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS session_id TEXT
  REFERENCES sessions(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_session ON push_subscriptions(session_id);

-- Signatures that the user's computers put on CLAUDE.md and Brain files. The key never leaves
-- those computers, so the site stores them without being able to make one.
CREATE TABLE IF NOT EXISTS computer_signatures (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(170) NOT NULL,
  hash VARCHAR(64) NOT NULL,
  signature VARCHAR(200) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, name)
);
