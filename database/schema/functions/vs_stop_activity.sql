-- atlas:import vehicle_service_can.sql
-- atlas:import vs_my_technician_id.sql
-- atlas:import ../tables/vs_technician_activities.sql

-- create "vs_stop_activity" function
CREATE FUNCTION "vs_stop_activity" ("p_activity" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  act record;
BEGIN
  SELECT * INTO act FROM vs_technician_activities WHERE id = p_activity;
  IF NOT FOUND THEN RAISE EXCEPTION 'Activity not found'; END IF;
  IF NOT (vehicle_service_can('manage_job_cards')
          OR (vehicle_service_can('record_own_work') AND act.technician_id = vs_my_technician_id())) THEN
    RAISE EXCEPTION 'You can only stop your own activity';
  END IF;
  IF act.ended_at IS NOT NULL THEN RETURN; END IF;
  UPDATE vs_technician_activities SET ended_at = GREATEST(started_at, timezone('utc', now())) WHERE id = p_activity;
END;
$$;
-- set comment to function: "vs_stop_activity"
COMMENT ON FUNCTION "vs_stop_activity" IS 'Stops a running non-productive activity: the technician''s own, or any for a supervisor (KAN-111).';
