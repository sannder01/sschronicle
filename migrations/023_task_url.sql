-- A link for a task: the assignment page of a task imported from an LMS calendar.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS url TEXT CHECK (url IS NULL OR char_length(url) <= 2000);
