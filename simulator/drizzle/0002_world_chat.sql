CREATE TABLE world_chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session TEXT NOT NULL,
  client_id TEXT NOT NULL,
  name TEXT NOT NULL,
  message TEXT NOT NULL,
  created INTEGER NOT NULL,
  UNIQUE(session, client_id)
);
--> statement-breakpoint
CREATE INDEX world_chat_created ON world_chat(created);
--> statement-breakpoint
CREATE TABLE world_chat_limits (
  session TEXT PRIMARY KEY,
  last_sent INTEGER NOT NULL
);
