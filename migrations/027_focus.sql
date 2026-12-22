-- Finished focus sessions (the pomodoro timer).
CREATE TABLE IF NOT EXISTS focus_sessions (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_id INTEGER NULL REFERENCES tasks(id) ON DELETE SET NULL,
  day DATE NOT NULL,
  minutes SMALLINT NOT NULL CHECK (minutes BETWEEN 1 AND 180),
  started_at TIMESTAMPTZ NOT NULL,
  finished_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, started_at)
);
CREATE INDEX IF NOT EXISTS idx_focus_sessions_day ON focus_sessions(user_id, day);
