-- atlas:import sm_can.sql
-- atlas:import sm_end_expired.sql

-- create "sm_confirm_block" function
CREATE FUNCTION "sm_confirm_block" ("p_block" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_block sm_blocks%ROWTYPE;
BEGIN
  PERFORM sm_end_expired();
  SELECT * INTO v_block FROM sm_blocks WHERE id = p_block;
  IF NOT FOUND OR NOT (sm_can('lead') OR (sm_can('block') AND v_block.blocked_by = auth.uid())) THEN
    RAISE EXCEPTION 'Block not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_block.status <> 'blocked' THEN
    RAISE EXCEPTION 'This block is no longer open. Check the stock and block it again.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE sm_blocks SET status = 'confirmed', confirmed_at = now() WHERE id = p_block;
END;
$$;
-- set comment to function: "sm_confirm_block"
COMMENT ON FUNCTION "sm_confirm_block" IS 'Supermarket: the salesperson (or sales admin) confirms the order within the hour; the stock stays reserved until dispatched or released.';
