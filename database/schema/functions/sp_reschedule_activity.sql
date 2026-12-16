-- atlas:import ../tables/sp_activities.sql

-- create "sp_reschedule_activity" function
CREATE FUNCTION "sp_reschedule_activity" ("p_id" uuid, "p_due_on" date, "p_reason" text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_rows integer;
BEGIN
  IF p_reason IS NULL OR length(btrim(p_reason)) < 1 OR length(p_reason) > 300 THEN
    RAISE EXCEPTION 'Give a reason (up to 300 letters) to move the activity.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM set_config('sp.reschedule_reason', btrim(p_reason), true);
  UPDATE sp_activities SET due_on = p_due_on WHERE id = p_id AND status = 'planned';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  PERFORM set_config('sp.reschedule_reason', '', true);
  IF v_rows = 0 THEN
    RAISE EXCEPTION 'No planned activity of yours with that id.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;
