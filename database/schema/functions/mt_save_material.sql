-- atlas:import mf_can.sql
-- atlas:import mt_count.sql
-- atlas:import ../tables/mt_bill_of_material_lines.sql

-- create "mt_save_material" function
CREATE FUNCTION "mt_save_material" ("p_id" uuid, "p_name" text, "p_kind" text, "p_unit" text, "p_low" numeric DEFAULT NULL, "p_active" boolean DEFAULT true, "p_first_count" numeric DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_id uuid;
  v_name text := regexp_replace(btrim(p_name), '\s+', ' ', 'g');
  v_old mt_materials%ROWTYPE;
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin changes the material list.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_name IS NULL OR v_name = '' THEN
    RAISE EXCEPTION 'Type the name of the material.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mt_stock'));
  IF EXISTS (SELECT 1 FROM mt_materials WHERE lower(regexp_replace(name, '\s+', '', 'g')) = lower(regexp_replace(v_name, '\s+', '', 'g')) AND id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION '% is already in the material list.', v_name USING ERRCODE = 'unique_violation';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO mt_materials (name, kind, unit, low_level) VALUES (v_name, p_kind, p_unit, p_low) RETURNING id INTO v_id;
    IF p_first_count IS NOT NULL THEN
      PERFORM mt_count(v_id, p_first_count, NULL);
    END IF;
    RETURN v_id;
  END IF;
  SELECT * INTO v_old FROM mt_materials WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Material not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_old.unit <> p_unit AND (EXISTS (SELECT 1 FROM mt_stock_movements WHERE material_id = p_id) OR EXISTS (SELECT 1 FROM mt_bill_of_material_lines WHERE material_id = p_id) OR EXISTS (SELECT 1 FROM mt_pack_materials WHERE material_id = p_id)) THEN
    RAISE EXCEPTION 'The unit cannot change once the material is counted or in a recipe. Add a new material instead.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT p_active AND EXISTS (SELECT 1 FROM mt_bill_of_material_lines WHERE material_id = p_id) THEN
    RAISE EXCEPTION 'This material is still in a battery recipe. Take it out there first.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE mt_materials SET name = v_name, kind = p_kind, unit = p_unit, low_level = p_low, is_active = p_active, updated_by = auth.uid(), updated_at = now() WHERE id = p_id;
  RETURN p_id;
END;
$$;
-- set comment to function: "mt_save_material"
COMMENT ON FUNCTION "mt_save_material" IS 'Materials, production planner or admin: add (p_id null, with an optional first count) or change a material of the list, or take it out of use.';
