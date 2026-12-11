-- atlas:import vehicle_service_can.sql
-- atlas:import vs_refresh_job_card_deviations.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_finish_problem_analysis" function
CREATE FUNCTION "vs_finish_problem_analysis" ("p_problem" uuid, "p_findings" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  prob vs_job_card_problems%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to finish an analysis';
  END IF;
  SELECT jc.* INTO card FROM vs_job_cards jc JOIN vs_job_card_problems p ON p.job_card_id = jc.id WHERE p.id = p_problem FOR UPDATE OF jc;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Problem not found'; END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  IF prob.analysis_started_at IS NULL THEN RAISE EXCEPTION 'Start the analysis first'; END IF;
  IF prob.analysis_done_at IS NOT NULL THEN RAISE EXCEPTION 'The analysis is already finished'; END IF;
  IF p_findings IS NULL OR btrim(p_findings) = '' THEN RAISE EXCEPTION 'Record the findings of the analysis'; END IF;

  PERFORM set_config('vehicle_service.analysis', 'on', TRUE);
  UPDATE vs_job_card_problems SET analysis_done_at = timezone('utc', now()), findings = btrim(p_findings) WHERE id = p_problem;
  PERFORM set_config('vehicle_service.analysis', 'off', TRUE);
  PERFORM vs_refresh_job_card_deviations(card.id);
END;
$$;
