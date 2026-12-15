-- Custom deadline reminders: a list of "minutes before the deadline" per user (0 = at the deadline).
ALTER TABLE notify_prefs ADD COLUMN IF NOT EXISTS reminders INTEGER[];
UPDATE notify_prefs SET reminders = ARRAY(
  SELECT m FROM unnest(ARRAY[1440, 60]) m
  WHERE (m = 1440 AND deadline_1d) OR (m = 60 AND deadline_1h)
) WHERE reminders IS NULL;

-- One row per reminder sent. The deadline is part of the key, so moving a task's due date
-- or time makes its reminders due again without resetting anything.
CREATE TABLE IF NOT EXISTS reminders_sent (
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  minutes INTEGER NOT NULL,
  due_at TIMESTAMPTZ NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (task_id, minutes, due_at)
);

-- Reminders the old fixed 1h / 1d scheme already sent are not sent again.
INSERT INTO reminders_sent(task_id, minutes, due_at)
SELECT t.id, k.m, d.at
FROM tasks t JOIN users u ON u.id = t.user_id
CROSS JOIN LATERAL (SELECT (t.due_date + CASE WHEN t.due_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  THEN t.due_time::time ELSE TIME '23:59' END) AT TIME ZONE COALESCE(u.settings->>'timezone','UTC') AS at) d
CROSS JOIN LATERAL (VALUES (60, t.pushed_1h), (1440, t.pushed_1d)) k(m, sent)
WHERE k.sent AND t.due_date IS NOT NULL AND d.at > NOW() - INTERVAL '1 day'
ON CONFLICT DO NOTHING;
