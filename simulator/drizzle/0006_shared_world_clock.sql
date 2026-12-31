CREATE TABLE IF NOT EXISTS shared_world_clock (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  minute INTEGER NOT NULL CHECK (minute >= 0 AND minute < 1440),
  set_at INTEGER NOT NULL
);
