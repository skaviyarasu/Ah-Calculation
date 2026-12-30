-- atlas:import mf_can.sql
-- atlas:import ../tables/mt_bill_of_material_lines.sql

-- create "mt_save_recipe" function
CREATE FUNCTION "mt_save_recipe" ("p_model" uuid, "p_lines" jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin changes a battery recipe.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sp_packs WHERE id = p_model) THEN
    RAISE EXCEPTION 'Choose the battery from the pack list.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN
    RAISE EXCEPTION 'The recipe could not be read.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mt_stock'));
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) l WHERE NOT EXISTS (SELECT 1 FROM mt_materials m WHERE m.id = (l->>'material_id')::uuid AND m.is_active)) THEN
    RAISE EXCEPTION 'Choose each material from the list.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) l WHERE COALESCE(round((l->>'quantity')::numeric, 3), 0) NOT BETWEEN 0.001 AND 100000) THEN
    RAISE EXCEPTION 'Type how much of each material goes into one battery.' USING ERRCODE = 'check_violation';
  END IF;
  IF (SELECT count(*) <> count(DISTINCT l->>'material_id') FROM jsonb_array_elements(p_lines) l) THEN
    RAISE EXCEPTION 'A material is in the recipe twice.' USING ERRCODE = 'check_violation';
  END IF;
  DELETE FROM mt_bill_of_material_lines WHERE pack_model_id = p_model;
  INSERT INTO mt_bill_of_material_lines (pack_model_id, material_id, quantity)
  SELECT p_model, (l->>'material_id')::uuid, round((l->>'quantity')::numeric, 3) FROM jsonb_array_elements(p_lines) l;
END;
$$;
-- set comment to function: "mt_save_recipe"
COMMENT ON FUNCTION "mt_save_recipe" IS 'Materials, production planner or admin: the whole recipe of a battery, lines [{material_id, quantity}] for one battery. Packs already released keep the recipe they were released with.';
