-- Quests become ordinary tasks: a task can train a stat, and the daily quests are tasks too,
-- so they show in Tasks and count in one place. The separate quests table goes away.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS stat TEXT
  CHECK (stat IN ('intellect', 'outlook', 'spirit', 'body', 'discipline', 'creativity'));
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS quest_day DATE;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS quest_slot SMALLINT CHECK (quest_slot BETWEEN 0 AND 9);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS quest_template TEXT CHECK (char_length(quest_template) <= 60);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS quest_params JSONB;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tasks_quest_fields') THEN
    ALTER TABLE tasks ADD CONSTRAINT tasks_quest_fields CHECK ((quest_day IS NULL) = (quest_slot IS NULL));
  END IF;
END
$$;
CREATE UNIQUE INDEX IF NOT EXISTS tasks_daily_quest ON tasks(user_id, quest_day, quest_slot)
  WHERE quest_slot IS NOT NULL;

-- A day's quests are dealt once; deleting one does not bring it back.
ALTER TABLE quest_days ADD COLUMN IF NOT EXISTS dealt BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF to_regclass('public.quests') IS NOT NULL THEN
    INSERT INTO tasks(user_id, title, priority, due_date, completed, status, completed_at, stat,
                      quest_day, quest_slot, quest_template, quest_params, source, created_at, updated_at,
                      notified_1h, notified_1d, pushed_1h, pushed_1d)
    SELECT user_id, title,
           CASE difficulty WHEN 'easy' THEN 'low' WHEN 'hard' THEN 'high' ELSE 'medium' END,
           CASE WHEN source = 'daily' THEN day END,
           completed_at IS NOT NULL,
           CASE WHEN completed_at IS NOT NULL THEN 'done' ELSE 'todo' END,
           completed_at, stat,
           CASE WHEN source = 'daily' THEN day END,
           CASE WHEN source = 'daily' THEN slot END,
           CASE WHEN source = 'daily' THEN template END,
           CASE WHEN source = 'daily' THEN params END,
           CASE WHEN source = 'daily' THEN 'quest' ELSE 'web' END,
           created_at, NOW(), TRUE, TRUE, TRUE, TRUE
    FROM quests
    ON CONFLICT DO NOTHING;
    INSERT INTO quest_days(user_id, day, dealt)
    SELECT DISTINCT user_id, day, TRUE FROM quests WHERE source = 'daily'
    ON CONFLICT (user_id, day) DO UPDATE SET dealt = TRUE;
    DROP TABLE quests;
  END IF;
END
$$;
