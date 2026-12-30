-- atlas:import sm_can.sql
-- atlas:import sm_end_expired.sql
-- atlas:import ../tables/sm_units.sql

-- create "sm_dispatch" function
CREATE FUNCTION "sm_dispatch" ("p_units" uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_n integer;
BEGIN
  IF NOT sm_can('manage') THEN
    RAISE EXCEPTION 'Only the production planner or production admin marks batteries dispatched.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM sm_end_expired();
  UPDATE sm_units u SET status = 'dispatched', ended_at = now(), ended_by = auth.uid()
   WHERE u.id = ANY (p_units) AND u.status = 'in_stock' AND u.stage = 'finished'
     AND (u.reserved OR EXISTS (SELECT 1 FROM sm_blocks b WHERE b.id = u.block_id AND b.status = 'confirmed'));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 OR v_n <> (SELECT count(DISTINCT x) FROM unnest(p_units) x) THEN
    RAISE EXCEPTION 'Only packed batteries of a confirmed order or a customer work order can be dispatched.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sm_blocks b SET status = 'dispatched', ended_at = now(), ended_by = auth.uid()
   WHERE b.status = 'confirmed' AND b.id IN (SELECT block_id FROM sm_units WHERE id = ANY (p_units))
     AND NOT EXISTS (SELECT 1 FROM sm_units u WHERE u.block_id = b.id AND u.status = 'in_stock');
END;
$$;
-- set comment to function: "sm_dispatch"
COMMENT ON FUNCTION "sm_dispatch" IS 'Supermarket, production planner or admin: packed batteries of a confirmed order (or made for a customer work order) left the store. The order is dispatched when its last battery has left. Until billing does this (phase 3).';
