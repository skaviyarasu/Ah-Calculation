-- atlas:import sm_can.sql
-- atlas:import sm_end_expired.sql
-- atlas:import mf_add_request.sql
-- atlas:import ../tables/sm_block_lines.sql

-- create "sm_confirm_block" function
CREATE FUNCTION "sm_confirm_block" ("p_block" uuid, "p_needed" date DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_block sm_blocks%ROWTYPE;
  v_short jsonb;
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
  SELECT jsonb_agg(jsonb_build_object('pack_model_id', pack_model_id, 'quantity', wanted - blocked)) INTO v_short
    FROM sm_block_lines WHERE block_id = p_block AND wanted > blocked;
  IF v_short IS NOT NULL THEN
    PERFORM mf_add_request('customer', v_block.customer_name, NULL, p_needed, v_block.note, v_short, p_block);
  END IF;
END;
$$;
-- set comment to function: "sm_confirm_block"
COMMENT ON FUNCTION "sm_confirm_block" IS 'Supermarket: the salesperson (or sales admin) confirms the order within the hour; the stock stays reserved until dispatched or released. What is short goes to the planner as a work order request (p_needed = when the customer needs it).';
