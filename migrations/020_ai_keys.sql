-- Personal keys for AI agents (a prompt with a key, no browser step) and read-only access.
ALTER TABLE oauth_tokens DROP CONSTRAINT IF EXISTS oauth_tokens_kind_check;
ALTER TABLE oauth_tokens ADD CONSTRAINT oauth_tokens_kind_check CHECK (kind IN ('access', 'refresh', 'key'));
ALTER TABLE oauth_tokens ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'full' CHECK (scope IN ('full', 'read'));
