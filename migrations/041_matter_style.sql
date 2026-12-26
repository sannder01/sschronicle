-- "Matter" is the new default look. Everyone who has an older one is moved to it once;
-- the older looks stay in Profile and are one press away.
UPDATE users SET settings = jsonb_set(settings, '{style}', '"matter"')
WHERE settings ? 'style' AND settings->>'style' <> 'matter';
