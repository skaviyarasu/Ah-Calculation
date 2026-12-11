-- atlas:import vehicle_service_can.sql
-- atlas:import vs_inspection_stage_of.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_technicians.sql

-- create "vs_assign_inspection" function
CREATE FUNCTION "vs_assign_inspection" ("p_job_card" uuid, "p_technician" uuid, "p_start" timestamptz, "p_end" timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  running_tech uuid;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to assign the inspection';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status <> 'open' OR card.phase <> 'inspection' THEN
    RAISE EXCEPTION 'The inspection is assigned while the job card is in Inspection';
  END IF;
  IF card.inspection_done_at IS NOT NULL THEN RAISE EXCEPTION 'The inspection is already finished'; END IF;
  SELECT l.technician_id INTO running_tech FROM vs_job_card_stage_logs l
   WHERE l.job_card_id = p_job_card AND l.problem_id IS NULL AND l.ended_at IS NULL AND l.stage_id = vs_inspection_stage_of(p_job_card)
   LIMIT 1;
  IF FOUND AND running_tech IS DISTINCT FROM p_technician THEN
    RAISE EXCEPTION 'The inspection is running; stop it before changing the technician';
  END IF;
  IF p_technician IS NULL THEN
    IF p_start IS NOT NULL OR p_end IS NOT NULL THEN RAISE EXCEPTION 'Pick the technician for the planned time'; END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM vs_technicians WHERE id = p_technician AND active) THEN RAISE EXCEPTION 'Pick an active technician'; END IF;
    IF (p_start IS NULL) <> (p_end IS NULL) OR p_end < p_start THEN RAISE EXCEPTION 'Enter the planned start (the end follows from the standard time)'; END IF;
  END IF;
  UPDATE vs_job_cards SET inspection_technician_id = p_technician, inspection_planned_start_at = p_start, inspection_planned_end_at = p_end WHERE id = p_job_card;
END;
$$;
-- set comment to function: "vs_assign_inspection"
COMMENT ON FUNCTION "vs_assign_inspection" IS 'An advisor assigns (or clears) the inspection technician and planned time of a job card in Inspection (KAN-110).';
