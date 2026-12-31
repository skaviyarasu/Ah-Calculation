-- atlas:import mf_can.sql
-- atlas:import ../tables/mt_stock_movements.sql

-- create "mt_count" function
CREATE FUNCTION "mt_count" ("p_material" uuid, "p_counted" numeric, "p_note" text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin counts materials.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_counted IS NULL OR p_counted < 0 OR p_counted > 10000000 THEN
    RAISE EXCEPTION 'Type how much you counted (0 or more).' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mt_stock'));
  IF NOT EXISTS (SELECT 1 FROM mt_materials WHERE id = p_material AND is_active) THEN
    RAISE EXCEPTION 'Material not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF COALESCE(length(btrim(p_note)), 0) = 0 AND EXISTS (SELECT 1 FROM mt_stock_movements WHERE material_id = p_material) THEN
    RAISE EXCEPTION 'Say why the stock is corrected.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO mt_stock_movements (material_id, kind, quantity, note)
  SELECT p_material, 'count', round(p_counted, 3) - COALESCE(sum(quantity), 0), COALESCE(NULLIF(btrim(p_note), ''), 'First count') FROM mt_stock_movements WHERE material_id = p_material;
END;
$$;
-- set comment to function: "mt_count"
COMMENT ON FUNCTION "mt_count" IS 'Materials, production planner or admin: what is on the shelf now, counted by hand; the difference is written. After the first count a reason is needed.';
