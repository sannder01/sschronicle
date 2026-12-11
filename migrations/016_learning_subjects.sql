-- How each subject or learning goal is going, in the learner's own words: a name, one of three
-- states (fine / needs work / not fine) and an optional short note. Not tied to maps.
CREATE TABLE IF NOT EXISTS learning_subjects (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(120) NOT NULL,
  state TEXT NOT NULL DEFAULT 'ok' CHECK (state IN ('ok','improve','bad')),
  note VARCHAR(300) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_learning_subjects_user ON learning_subjects(user_id, created_at);
