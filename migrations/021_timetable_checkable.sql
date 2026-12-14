-- A timetable item can skip the done tick (e.g. university classes); old items keep it.
ALTER TABLE timetable_entries ADD COLUMN IF NOT EXISTS checkable BOOLEAN NOT NULL DEFAULT TRUE;
