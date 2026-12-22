-- Tasks can repeat and hold a short list of steps.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS repeat TEXT
  CHECK (repeat IN ('daily', 'weekdays', 'weekly', 'biweekly', 'monthly'));
-- the day of the month a monthly task belongs to: the 31st stays the 31st after February
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS repeat_day SMALLINT CHECK (repeat_day BETWEEN 1 AND 31);
-- the finished task this one follows, so finishing twice cannot make two copies
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS repeat_prev INTEGER REFERENCES tasks(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tasks_repeat_prev ON tasks(repeat_prev) WHERE repeat_prev IS NOT NULL;
-- [{"id": 1, "title": "...", "done": false}]
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS subtasks JSONB NOT NULL DEFAULT '[]'::jsonb;
