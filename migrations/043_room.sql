-- "Room": a 3D room of the user's own. The files stay here and never get into the repository;
-- the site takes only a pack signed by its owner's computer (lib/room.js).
CREATE TABLE IF NOT EXISTS room_packs (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parts JSONB NOT NULL,
  ready BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_room_packs_user ON room_packs(user_id);

CREATE TABLE IF NOT EXISTS room_parts (
  pack_id UUID NOT NULL REFERENCES room_packs(id) ON DELETE CASCADE,
  n SMALLINT NOT NULL,
  data BYTEA NOT NULL,
  PRIMARY KEY (pack_id, n)
);
