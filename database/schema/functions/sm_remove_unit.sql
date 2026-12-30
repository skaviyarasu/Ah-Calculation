-- atlas:import sm_can.sql
-- atlas:import sm_end_expired.sql
-- atlas:import ../tables/sm_units.sql

-- create "sm_remove_unit" function
CREATE FUNCTION "sm_remove_unit" ("p_unit" uuid, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_unit sm_units%ROWTYPE;
BEGIN
  IF NOT sm_can('manage') THEN
    RAISE EXCEPTION 'Only the production planner or production admin corrects stock.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Say why.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM sm_end_expired();
  SELECT * INTO v_unit FROM sm_units WHERE id = p_unit AND status = 'in_stock' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This battery is not in stock.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_unit.block_id IS NOT NULL OR v_unit.reserved THEN
    RAISE EXCEPTION 'This battery is held for an order. Release it first.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM mf_packs WHERE id = v_unit.mf_pack_id AND status = 'in_line') THEN
    RAISE EXCEPTION 'This battery is still on the production line.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sm_units SET status = 'removed', removed_reason = btrim(p_reason), ended_at = now(), ended_by = auth.uid() WHERE id = p_unit;
END;
$$;
-- set comment to function: "sm_remove_unit"
COMMENT ON FUNCTION "sm_remove_unit" IS 'Supermarket, production planner or admin: take a free battery out of the count, with the reason (counted wrong, damaged).';
