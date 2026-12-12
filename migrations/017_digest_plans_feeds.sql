-- Plans for a day ("На завтра" on a task), web push notifications (morning digest and
-- deadline reminders) and calendar feeds (an LMS iCal link) whose events become tasks.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS plan_date DATE;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS external_id TEXT;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS pushed_1h BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS pushed_1d BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_external
  ON tasks(user_id, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_plan ON tasks(user_id, plan_date) WHERE plan_date IS NOT NULL;

-- One row per browser/device that allowed notifications.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE CHECK (char_length(endpoint) <= 1000),
  p256dh TEXT NOT NULL CHECK (char_length(p256dh) <= 200),
  auth TEXT NOT NULL CHECK (char_length(auth) <= 100),
  device VARCHAR(120) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_sent_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);

CREATE TABLE IF NOT EXISTS notify_prefs (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  digest_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  digest_time TEXT NOT NULL DEFAULT '07:30' CHECK (digest_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  last_digest_on DATE,
  deadline_1d BOOLEAN NOT NULL DEFAULT TRUE,
  deadline_1h BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS calendar_feeds (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  url TEXT NOT NULL CHECK (char_length(url) <= 2000),
  name VARCHAR(80) NOT NULL DEFAULT 'LMS',
  last_synced_at TIMESTAMPTZ,
  last_error TEXT,
  imported INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_calendar_feeds_user ON calendar_feeds(user_id);
CREATE INDEX IF NOT EXISTS idx_calendar_feeds_sync ON calendar_feeds(last_synced_at NULLS FIRST);

-- Server-generated settings that must survive deploys (web push VAPID key pair when the
-- VAPID_* environment variables are not set).
CREATE TABLE IF NOT EXISTS app_secrets (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
