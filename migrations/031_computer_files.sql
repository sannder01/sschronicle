-- CLAUDE.md and Brain are files that the user's computers pull. A connected app changes them only
-- when the user ticked that box. Keys made before this choice existed keep working as they did.
ALTER TABLE oauth_codes ADD COLUMN IF NOT EXISTS can_sync BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE oauth_tokens ADD COLUMN IF NOT EXISTS can_sync BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE oauth_tokens SET can_sync=TRUE WHERE kind='key' AND scope='full';
