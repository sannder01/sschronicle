-- Exam preparation: an exam with its date and question/answer cards reviewed at growing gaps.
CREATE TABLE IF NOT EXISTS exams (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(160) NOT NULL,
  exam_date DATE NULL,
  map_id INTEGER NULL REFERENCES learning_maps(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_exams_user ON exams(user_id, exam_date);

CREATE TABLE IF NOT EXISTS study_cards (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  doc_id INTEGER NULL REFERENCES learning_docs(id) ON DELETE SET NULL,
  question VARCHAR(500) NOT NULL,
  answer VARCHAR(2000) NOT NULL,
  interval_days SMALLINT NOT NULL DEFAULT 0,
  ease NUMERIC(4,2) NOT NULL DEFAULT 2.5,
  reps SMALLINT NOT NULL DEFAULT 0,
  lapses SMALLINT NOT NULL DEFAULT 0,
  -- NULL until the first answer: a new card
  due_on DATE NULL,
  first_reviewed DATE NULL,
  last_reviewed DATE NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_study_cards_exam ON study_cards(exam_id, due_on);
CREATE INDEX IF NOT EXISTS idx_study_cards_user ON study_cards(user_id, due_on);
