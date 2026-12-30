-- atlas:import sm_can.sql
-- atlas:import sm_end_expired.sql

-- create "sm_extend_block" function
CREATE FUNCTION "sm_extend_block" ("p_block" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT sm_can('lead') THEN
    RAISE EXCEPTION 'Only the sales admin gives more time.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM sm_end_expired();
  UPDATE sm_blocks SET expires_at = clock_timestamp() + interval '1 hour' WHERE id = p_block AND status = 'blocked';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This block is no longer open.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
-- set comment to function: "sm_extend_block"
COMMENT ON FUNCTION "sm_extend_block" IS 'Supermarket, sales admin: a running block gets a full hour from now.';
