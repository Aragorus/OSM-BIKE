CREATE TABLE IF NOT EXISTS shared_roads (
  id TEXT PRIMARY KEY,
  document TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS road_editor_sessions (
  token TEXT PRIMARY KEY,
  expires INTEGER NOT NULL
);
