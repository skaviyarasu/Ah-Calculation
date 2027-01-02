-- atlas:import dl_can.sql
-- atlas:import ../tables/dl_entered.sql
-- atlas:import ../tables/dl_sales.sql
-- atlas:import ../tables/sm_units.sql

-- create "dl_unload" function
CREATE FUNCTION "dl_unload" ("p_unit" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_entry dl_entered%ROWTYPE;
BEGIN
  IF NOT dl_can('manage') THEN
    RAISE EXCEPTION 'Only the sales admin removes a loaded battery.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- not while the dealer is registering its sale
  PERFORM 1 FROM sm_units WHERE id = p_unit FOR UPDATE;
  IF EXISTS (SELECT 1 FROM dl_sales WHERE unit_id = p_unit AND cancelled_at IS NULL) THEN
    RAISE EXCEPTION 'The dealer has registered the sale of this battery. Cancel the sale first.' USING ERRCODE = 'check_violation';
  END IF;
  DELETE FROM dl_entered WHERE unit_id = p_unit RETURNING * INTO v_entry;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Battery not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT v_entry.was_known THEN
    UPDATE sm_units SET status = 'removed', removed_reason = 'Loaded for a dealer by mistake' WHERE id = p_unit;
  END IF;
END;
$$;
-- set comment to function: "dl_unload"
COMMENT ON FUNCTION "dl_unload" IS 'Dealers, sales admin: a battery loaded by mistake (wrong dealer, model, warranty or serial number), while its sale is not registered; it can be loaded again.';
