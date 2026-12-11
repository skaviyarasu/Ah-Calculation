-- atlas:import vehicle_service_can.sql
-- atlas:import vs_my_technician_id.sql
-- atlas:import vs_inspection_stage_of.sql
-- atlas:import ../tables/vs_job_card_checks.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql

-- create "vs_finish_my_inspection" function
CREATE FUNCTION "vs_finish_my_inspection" ("p_job_card" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  card vs_job_cards%ROWTYPE;
  log_id uuid;
  left_count integer;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF me IS NULL OR card.inspection_technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This inspection is not assigned to you'; END IF;
  IF card.status <> 'open' OR card.phase <> 'inspection' THEN RAISE EXCEPTION 'The job card is no longer in Inspection'; END IF;
  IF card.inspection_done_at IS NOT NULL THEN RAISE EXCEPTION 'The inspection is already finished'; END IF;
  SELECT l.id INTO log_id FROM vs_job_card_stage_logs l
   WHERE l.job_card_id = p_job_card AND l.problem_id IS NULL AND l.technician_id = me AND l.ended_at IS NULL AND l.stage_id = vs_inspection_stage_of(p_job_card)
   LIMIT 1;
  IF log_id IS NULL THEN RAISE EXCEPTION 'Start the inspection first'; END IF;
  SELECT count(*) INTO left_count FROM vs_job_card_checks WHERE job_card_id = p_job_card AND result IS NULL;
  IF left_count > 0 THEN RAISE EXCEPTION 'Answer every check first: % left', left_count; END IF;
  UPDATE vs_job_card_stage_logs SET ended_at = GREATEST(now(), started_at) WHERE id = log_id;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET inspection_done_at = now() WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
-- set comment to function: "vs_finish_my_inspection"
COMMENT ON FUNCTION "vs_finish_my_inspection" IS 'A technician finishes the inspection assigned to them once every check is answered (KAN-110).';
