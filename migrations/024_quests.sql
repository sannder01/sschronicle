-- Quests on the progress page: three random daily quests and the user's own quests.
-- Each quest raises one of six stats; completed quests also add to the profile XP.
CREATE TABLE IF NOT EXISTS quests (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('daily', 'custom')),
  slot SMALLINT CHECK (slot BETWEEN 0 AND 9),
  template TEXT CHECK (char_length(template) <= 60),
  params JSONB NOT NULL DEFAULT '{}'::jsonb,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  stat TEXT NOT NULL CHECK (stat IN ('intellect', 'outlook', 'spirit', 'body', 'discipline', 'creativity')),
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  xp INTEGER NOT NULL CHECK (xp BETWEEN 0 AND 200),
  completed_at TIMESTAMPTZ,
  completed_day DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((completed_at IS NULL) = (completed_day IS NULL)),
  CHECK ((source = 'daily') = (slot IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS quests_daily_slot ON quests(user_id, day, slot) WHERE source = 'daily';
CREATE INDEX IF NOT EXISTS idx_quests_user_day ON quests(user_id, day);
CREATE INDEX IF NOT EXISTS idx_quests_user_done ON quests(user_id, completed_day) WHERE completed_at IS NOT NULL;

-- One reroll of a daily quest per day.
CREATE TABLE IF NOT EXISTS quest_days (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  rerolls SMALLINT NOT NULL DEFAULT 0 CHECK (rerolls >= 0),
  PRIMARY KEY (user_id, day)
);
