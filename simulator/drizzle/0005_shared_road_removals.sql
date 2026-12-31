CREATE TABLE IF NOT EXISTS shared_road_removals (
  map_id INTEGER NOT NULL,
  road_key TEXT NOT NULL,
  PRIMARY KEY (map_id, road_key)
);
