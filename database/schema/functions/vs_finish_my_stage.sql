-- atlas:import vehicle_service_can.sql
-- atlas:import vs_my_technician_id.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_finish_my_stage" function
CREATE FUNCTION "vs_finish_my_stage" ("p_log" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  log_row record;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  SELECT l.technician_id, l.ended_at, jc.status AS card_status INTO log_row
    FROM vs_job_card_stage_logs l JOIN vs_job_cards jc ON jc.id = l.job_card_id
   WHERE l.id = p_log;
  IF NOT FOUND THEN RAISE EXCEPTION 'Stage not found'; END IF;
  IF me IS NULL OR log_row.technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This stage is not yours'; END IF;
  IF log_row.ended_at IS NOT NULL THEN RAISE EXCEPTION 'This stage is already finished'; END IF;
  IF log_row.card_status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  UPDATE vs_job_card_stage_logs SET ended_at = GREATEST(now(), started_at) WHERE id = p_log;
END;
$$;
-- set comment to function: "vs_finish_my_stage"
COMMENT ON FUNCTION "vs_finish_my_stage" IS 'A technician finishes their own running stage (KAN-106 My work).';
