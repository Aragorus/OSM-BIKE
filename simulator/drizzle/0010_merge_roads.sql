DROP TRIGGER IF EXISTS replace_base_road_after_insert;
CREATE TRIGGER replace_base_road_after_insert
AFTER INSERT ON shared_roads
WHEN json_type(NEW.document, '$.replaces') IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO shared_road_removals(map_id, road_key)
  SELECT json_extract(NEW.document, '$.mapId'),value
  FROM json_each(NEW.document, '$.replaces');
END;
