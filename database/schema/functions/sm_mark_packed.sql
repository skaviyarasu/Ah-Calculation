-- atlas:import sm_can.sql
-- atlas:import ../tables/sm_units.sql

-- create "sm_mark_packed" function
CREATE FUNCTION "sm_mark_packed" ("p_units" uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT sm_can('pack') THEN
    RAISE EXCEPTION 'Only production marks a battery packed.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  IF EXISTS (SELECT 1 FROM sm_units u JOIN mf_packs p ON p.id = u.mf_pack_id WHERE u.id = ANY (p_units) AND p.status = 'in_line') THEN
    RAISE EXCEPTION 'This battery is on the production line: finish Packing there.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sm_units SET stage = 'finished', packed_at = now() WHERE id = ANY (p_units) AND status = 'in_stock' AND stage = 'before_packing';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No battery waiting for packing was chosen.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
-- set comment to function: "sm_mark_packed"
COMMENT ON FUNCTION "sm_mark_packed" IS 'Supermarket, production: batteries loaded by hand before packing are now packed. Packs on the line move by themselves when Packing is finished.';
