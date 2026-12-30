-- atlas:import sm_can.sql
-- atlas:import sm_end_expired.sql

-- create "sm_release_block" function
CREATE FUNCTION "sm_release_block" ("p_block" uuid, "p_reason" text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_block sm_blocks%ROWTYPE;
BEGIN
  PERFORM sm_end_expired();
  SELECT * INTO v_block FROM sm_blocks WHERE id = p_block;
  IF NOT FOUND OR NOT (sm_can('lead') OR (sm_can('block') AND v_block.blocked_by = auth.uid())) THEN
    RAISE EXCEPTION 'Block not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_block.status NOT IN ('blocked', 'confirmed') THEN
    RAISE EXCEPTION 'This block has already ended.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_block.status = 'confirmed' AND (p_reason IS NULL OR length(btrim(p_reason)) = 0) THEN
    RAISE EXCEPTION 'Say why the confirmed order is cancelled.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sm_units SET block_id = NULL WHERE block_id = p_block AND status = 'in_stock';
  UPDATE sm_blocks SET status = 'released', ended_at = now(), ended_by = auth.uid(), end_reason = NULLIF(btrim(p_reason), '') WHERE id = p_block;
END;
$$;
-- set comment to function: "sm_release_block"
COMMENT ON FUNCTION "sm_release_block" IS 'Supermarket: the salesperson (or sales admin) gives the stock back; a confirmed order needs a reason. Batteries already dispatched stay dispatched.';
