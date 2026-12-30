-- atlas:import ../tables/mt_pack_materials.sql
-- atlas:import ../tables/mt_stock_movements.sql

-- create "mt_use_pack" function
CREATE FUNCTION "mt_use_pack" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM mf_packs WHERE id = NEW.pack_id AND status = 'in_line') THEN
    RETURN NULL;
  END IF;
  WITH used AS (UPDATE mt_pack_materials SET used_at = now() WHERE pack_id = NEW.pack_id AND used_at IS NULL RETURNING material_id, quantity)
  INSERT INTO mt_stock_movements (material_id, kind, quantity, pack_id) SELECT material_id, 'used', -quantity, NEW.pack_id FROM used;
  RETURN NULL;
END;
$$;
-- set comment to function: "mt_use_pack"
COMMENT ON FUNCTION "mt_use_pack" IS 'Materials: when the first stage of a pack (assembly) starts, its reserved materials are taken off the stock, once. Never stops production: the stock may go below zero until it is counted again.';
