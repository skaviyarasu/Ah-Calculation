-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_start_problem_analysis" function
CREATE FUNCTION "vs_start_problem_analysis" ("p_problem" uuid, "p_technician" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  prob vs_job_card_problems%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to start an analysis';
  END IF;
  SELECT jc.* INTO card FROM vs_job_cards jc JOIN vs_job_card_problems p ON p.job_card_id = jc.id WHERE p.id = p_problem FOR UPDATE OF jc;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Problem not found'; END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  IF NOT prob.needs_analysis THEN RAISE EXCEPTION 'This problem is not marked as needing analysis'; END IF;
  IF prob.approval = 'declined' THEN RAISE EXCEPTION 'The customer declined this problem'; END IF;
  IF prob.analysis_started_at IS NOT NULL THEN RAISE EXCEPTION 'The analysis has already started'; END IF;
  IF p_technician IS NULL THEN RAISE EXCEPTION 'Choose the technician doing the analysis'; END IF;

  PERFORM set_config('vehicle_service.analysis', 'on', TRUE);
  UPDATE vs_job_card_problems SET analysis_technician_id = p_technician, analysis_started_at = timezone('utc', now()) WHERE id = p_problem;
  PERFORM set_config('vehicle_service.analysis', 'off', TRUE);
END;
$$;
