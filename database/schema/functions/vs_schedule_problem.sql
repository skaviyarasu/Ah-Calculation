-- atlas:import vehicle_service_can.sql
-- atlas:import vs_job_card_follow_schedule.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_technicians.sql

-- create "vs_schedule_problem" function
CREATE FUNCTION "vs_schedule_problem" ("p_problem" uuid, "p_technician" uuid, "p_start" timestamptz, "p_end" timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  prob vs_job_card_problems%ROWTYPE;
  card vs_job_cards%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to schedule work';
  END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Problem not found'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = prob.job_card_id;
  IF card.status <> 'open' OR card.phase NOT IN ('planning', 'scheduled', 'in_service') THEN
    RAISE EXCEPTION 'Work is scheduled after the customer''s approval, while the job card is open';
  END IF;
  IF prob.approval <> 'approved' OR prob.status <> 'open' THEN RAISE EXCEPTION 'Only approved, open problems are scheduled'; END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_technicians WHERE id = p_technician AND active) THEN
    RAISE EXCEPTION 'Pick an active technician';
  END IF;
  -- KAN-241: hours are required; the slot length, the deviations and the delivery date follow from them.
  IF prob.estimated_hours IS NULL THEN RAISE EXCEPTION 'Enter the hours for this problem first'; END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN RAISE EXCEPTION 'Enter the planned start (the end follows from the estimate)'; END IF;
  IF prob.spares_state = 'not_available' THEN
    RAISE EXCEPTION 'The spares are not available; quote a substitute or record the customer''s decline';
  END IF;
  IF prob.spares_state IN ('not_checked', 'to_order') THEN
    RAISE EXCEPTION 'Check or order the spares first; work is scheduled once they are in hand or have an expected date';
  END IF;
  IF prob.spares_state = 'ordered' AND p_start < prob.spares_eta THEN
    RAISE EXCEPTION 'The spares are expected %; plan the work after that', to_char(prob.spares_eta AT TIME ZONE 'Asia/Kolkata', 'DD Mon HH24:MI');
  END IF;
  IF prob.outsourced AND prob.outsource_returned_at IS NULL THEN
    IF prob.outsource_sent_at IS NULL THEN RAISE EXCEPTION 'Send the work to the vendor first; it is scheduled once it has a due date'; END IF;
    IF p_start < prob.outsource_due_at THEN
      RAISE EXCEPTION 'The vendor is due back %; plan the work after that', to_char(prob.outsource_due_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon HH24:MI');
    END IF;
  END IF;
  PERFORM set_config('vehicle_service.schedule', 'on', TRUE);
  UPDATE vs_job_card_problems SET technician_id = p_technician, planned_start_at = p_start, planned_end_at = p_end WHERE id = prob.id;
  PERFORM set_config('vehicle_service.schedule', 'off', TRUE);
  PERFORM vs_job_card_follow_schedule(card.id);
END;
$$;
