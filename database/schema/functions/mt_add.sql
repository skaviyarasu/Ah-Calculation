-- atlas:import mf_can.sql
-- atlas:import ../tables/mt_stock_movements.sql

-- create "mt_add" function
CREATE FUNCTION "mt_add" ("p_material" uuid, "p_quantity" numeric, "p_kind" text, "p_note" text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin adds materials.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('received', 'returned') THEN
    RAISE EXCEPTION 'Choose goods received or parts added back.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_quantity IS NULL OR round(p_quantity, 3) <= 0 OR p_quantity > 10000000 THEN
    RAISE EXCEPTION 'Type how much came in (more than 0).' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM mt_materials WHERE id = p_material AND is_active) THEN
    RAISE EXCEPTION 'Material not found.' USING ERRCODE = 'no_data_found';
  END IF;
  INSERT INTO mt_stock_movements (material_id, kind, quantity, note) VALUES (p_material, p_kind, round(p_quantity, 3), NULLIF(btrim(p_note), ''));
END;
$$;
-- set comment to function: "mt_add"
COMMENT ON FUNCTION "mt_add" IS 'Materials, production planner or admin: goods received, or reusable parts added back.';
