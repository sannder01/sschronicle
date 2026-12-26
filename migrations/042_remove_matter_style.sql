-- Remove the deprecated "matter" style from the classic version and restore users to "soft".
UPDATE users SET settings = jsonb_set(settings, '{style}', '"soft"')
WHERE settings->>'style' = 'matter';
