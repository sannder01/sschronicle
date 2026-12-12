-- XP from completed tasks that were removed in bulk (e.g. disconnecting an LMS calendar).
-- Profile XP is computed from completed tasks, so their XP is moved here before deleting.
CREATE TABLE IF NOT EXISTS xp_kept (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
