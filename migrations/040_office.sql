-- "Office": which AI agents work right now. A device (a computer or the cloud) sends short statuses
-- with its own key. The key opens nothing else, and only its SHA-256 hash is stored.
CREATE TABLE IF NOT EXISTS office_devices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(40) NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_office_devices_user ON office_devices(user_id);

-- No texts, names or paths: a random id and three words from fixed lists.
CREATE TABLE IF NOT EXISTS office_agents (
  device_id TEXT NOT NULL REFERENCES office_devices(id) ON DELETE CASCADE,
  agent_id VARCHAR(36) NOT NULL,
  ai VARCHAR(12) NOT NULL CHECK (ai IN ('claude', 'codex', 'gemini', 'other')),
  state VARCHAR(12) NOT NULL CHECK (state IN ('working', 'waiting', 'idle')),
  action VARCHAR(12) CHECK (action IN ('think', 'read', 'write', 'run', 'web', 'team')),
  first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  since TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (device_id, agent_id)
);
CREATE INDEX IF NOT EXISTS idx_office_agents_seen ON office_agents(seen_at);
