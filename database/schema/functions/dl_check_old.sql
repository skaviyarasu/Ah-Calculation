-- atlas:import dl_can.sql
-- atlas:import ../tables/dl_entered.sql
-- atlas:import ../tables/dl_sales.sql
-- atlas:import ../tables/sm_units.sql

-- create "dl_check_old" function
CREATE FUNCTION "dl_check_old" ("p_entries" uuid[], "p_accept" boolean, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  v_reason text := NULLIF(btrim(p_reason), '');
  v_entry dl_entered%ROWTYPE;
  v_n integer := 0;
BEGIN
  IF NOT dl_can('manage') THEN
    RAISE EXCEPTION 'Only the sales admin checks batteries a dealer entered.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_accept IS NULL OR (NOT p_accept AND (v_reason IS NULL OR length(v_reason) > 500)) THEN
    RAISE EXCEPTION 'Type why the battery is not accepted.' USING ERRCODE = 'check_violation';
  END IF;
  FOR v_entry IN SELECT * FROM dl_entered WHERE id = ANY (p_entries) AND accepted_at IS NULL AND rejected_at IS NULL FOR UPDATE LOOP
    v_n := v_n + 1;
    IF p_accept THEN
      UPDATE dl_entered SET accepted_at = now(), checked_by = auth.uid() WHERE id = v_entry.id;
    ELSE
      UPDATE dl_sales SET cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = v_reason, next_follow_up = NULL WHERE unit_id = v_entry.unit_id AND cancelled_at IS NULL;
      UPDATE dl_entered SET rejected_at = now(), checked_by = auth.uid(), reject_reason = v_reason WHERE id = v_entry.id;
      IF NOT v_entry.was_known THEN
        UPDATE sm_units SET status = 'removed', removed_reason = v_reason WHERE id = v_entry.unit_id;
      END IF;
    END IF;
  END LOOP;
  IF v_n = 0 THEN
    RAISE EXCEPTION 'These batteries are already checked.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;
-- set comment to function: "dl_check_old"
COMMENT ON FUNCTION "dl_check_old" IS 'Dealers, sales admin: accept batteries a dealer entered, or not, with the reason the dealer sees (also cancels a registered sale; the serial number can be entered again).';
