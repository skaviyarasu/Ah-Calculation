-- atlas:import sm_can.sql
-- atlas:import sm_end_expired.sql
-- atlas:import ../tables/sm_units.sql

-- create "sm_free_unit" function
CREATE FUNCTION "sm_free_unit" ("p_unit" uuid, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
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
  IF NOT v_unit.reserved THEN
    RAISE EXCEPTION 'This battery is not reserved for a customer work order.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sm_units SET reserved = false, freed_by = auth.uid(), freed_reason = btrim(p_reason) WHERE id = p_unit;
END;
$$;
-- set comment to function: "sm_free_unit"
COMMENT ON FUNCTION "sm_free_unit" IS 'Supermarket, production planner or admin: a battery made for a customer work order becomes free stock, with the reason (the customer no longer wants it).';
