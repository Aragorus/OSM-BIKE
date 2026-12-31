CREATE TRIGGER IF NOT EXISTS replace_base_road_after_insert
AFTER INSERT ON shared_roads
WHEN json_extract(NEW.document, '$.replaces') IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO shared_road_removals(map_id, road_key)
  VALUES (json_extract(NEW.document, '$.mapId'),json_extract(NEW.document, '$.replaces'));
END;
