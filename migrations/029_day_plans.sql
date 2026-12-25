-- One-off schedule items: they belong to one date and never repeat; past ones are the history.
CREATE TABLE IF NOT EXISTS day_plans (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  start_min SMALLINT NOT NULL CHECK (start_min BETWEEN 0 AND 1435),
  end_min SMALLINT NOT NULL CHECK (end_min BETWEEN 5 AND 1440),
  title VARCHAR(120) NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other'
    CHECK (kind IN ('study','work','sport','food','rest','other')),
  room VARCHAR(60) NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  color TEXT NOT NULL DEFAULT 'accent',
  done BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_min > start_min)
);
CREATE INDEX IF NOT EXISTS idx_day_plans_user_day ON day_plans(user_id, day, start_min);
