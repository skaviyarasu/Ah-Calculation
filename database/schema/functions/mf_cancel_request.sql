-- atlas:import mf_can.sql
-- atlas:import sm_close_order.sql

-- create "mf_cancel_request" function
CREATE FUNCTION "mf_cancel_request" ("p_request" uuid, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_block uuid;
BEGIN
  IF NOT mf_can('manage_work_orders') THEN
    RAISE EXCEPTION 'Only the production planner or production admin turns down a request.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Say why.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  UPDATE mf_requests SET status = 'cancelled', cancel_reason = btrim(p_reason), ended_at = now(), ended_by = auth.uid()
   WHERE id = p_request AND status = 'open' RETURNING block_id INTO v_block;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This request is no longer open.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_block IS NOT NULL THEN
    PERFORM sm_close_order(v_block, 'Not made: ' || btrim(p_reason));
  END IF;
END;
$$;
-- set comment to function: "mf_cancel_request"
COMMENT ON FUNCTION "mf_cancel_request" IS 'Production planner or admin: turn down an open request with the reason, which sales sees on the order. Batteries already held for the order stay held.';
