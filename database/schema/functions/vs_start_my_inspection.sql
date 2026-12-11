-- atlas:import vehicle_service_can.sql
-- atlas:import vs_my_technician_id.sql
-- atlas:import vs_inspection_stage_of.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql

-- create "vs_start_my_inspection" function
CREATE FUNCTION "vs_start_my_inspection" ("p_job_card" uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  card vs_job_cards%ROWTYPE;
  stage uuid;
  log_id uuid;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  IF me IS NULL THEN RAISE EXCEPTION 'Your login is not linked to a technician yet; ask the admin to link it in Service set-up'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.inspection_technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This inspection is not assigned to you'; END IF;
  IF card.status <> 'open' OR card.phase <> 'inspection' THEN RAISE EXCEPTION 'The job card is no longer in Inspection'; END IF;
  IF card.inspection_done_at IS NOT NULL THEN RAISE EXCEPTION 'The inspection is already finished'; END IF;
  stage := vs_inspection_stage_of(p_job_card);
  IF stage IS NULL THEN RAISE EXCEPTION 'No inspection stage is set for this service type; ask the admin to mark one in Service set-up'; END IF;
  -- The stage-log triggers still allow one running stage per technician.
  INSERT INTO vs_job_card_stage_logs (job_card_id, stage_id, problem_id, technician_id)
  VALUES (p_job_card, stage, NULL, me)
  RETURNING id INTO log_id;
  RETURN log_id;
END;
$$;
-- set comment to function: "vs_start_my_inspection"
COMMENT ON FUNCTION "vs_start_my_inspection" IS 'A technician starts the inspection assigned to them; time is logged on the inspection stage (KAN-110).';
