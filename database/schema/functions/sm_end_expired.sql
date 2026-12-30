-- atlas:import ../tables/sm_units.sql

-- create "sm_end_expired" function
CREATE FUNCTION "sm_end_expired" () RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  -- one change of the stock at a time: two people cannot block the same battery
  PERFORM pg_advisory_xact_lock(hashtext('sm_stock'));
  UPDATE sm_units u SET block_id = NULL
    FROM sm_blocks b
   WHERE b.id = u.block_id AND u.status = 'in_stock' AND b.status = 'blocked' AND b.expires_at <= clock_timestamp();
  UPDATE sm_blocks SET status = 'released', ended_at = expires_at, end_reason = 'The hour ran out'
   WHERE status = 'blocked' AND expires_at <= clock_timestamp();
END;
$$;
-- set comment to function: "sm_end_expired"
COMMENT ON FUNCTION "sm_end_expired" IS 'Supermarket, internal: takes the stock lock for this transaction and ends blocks past their hour. Not callable by users.';
