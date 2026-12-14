-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_checks.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_quality_check_items.sql
-- atlas:import ../tables/vs_job_card_quality_checks.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_complete_job_card" function
CREATE FUNCTION "vs_complete_job_card" ("p_job_card" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  current_status TEXT;
  qc vs_job_card_quality_checks%ROWTYPE;
  n INTEGER;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to complete job cards';
  END IF;
  SELECT status INTO current_status FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF current_status <> 'open' THEN RAISE EXCEPTION 'Only an open job card can be completed (it is %)', current_status; END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_job_card_problems WHERE job_card_id = p_job_card) THEN
    RAISE EXCEPTION 'Add at least one problem before completing the job card';
  END IF;
  IF EXISTS (SELECT 1 FROM vs_job_card_stage_logs WHERE job_card_id = p_job_card AND ended_at IS NULL) THEN
    RAISE EXCEPTION 'Stop the running stage before completing the job card';
  END IF;
  -- KAN-125: a check action still running (e.g. the battery is charging) holds completion.
  SELECT count(*) INTO n FROM vs_job_card_checks c WHERE c.job_card_id = p_job_card AND c.result = 'action_pending';
  IF n > 0 THEN RAISE EXCEPTION 'Finish the check actions first: % still in progress', n; END IF;
  -- KAN-101: a passed final quality check, covering every approved problem, with no work after it.
  SELECT * INTO qc FROM vs_job_card_quality_checks WHERE job_card_id = p_job_card ORDER BY checked_at DESC, id DESC LIMIT 1;
  IF qc.id IS NULL THEN RAISE EXCEPTION 'Record a passed quality check first'; END IF;
  IF NOT qc.passed THEN RAISE EXCEPTION 'The last quality check failed; fix the problems and check again'; END IF;
  SELECT count(*) INTO n FROM vs_job_card_problems p
   WHERE p.job_card_id = p_job_card AND p.approval = 'approved'
     AND NOT EXISTS (SELECT 1 FROM vs_job_card_quality_check_items i WHERE i.check_id = qc.id AND i.problem_id = p.id);
  IF n > 0 THEN RAISE EXCEPTION 'The last quality check does not cover % approved problem(s); check again', n; END IF;
  IF EXISTS (SELECT 1 FROM vs_job_card_stage_logs WHERE job_card_id = p_job_card AND started_at > qc.checked_at) THEN
    RAISE EXCEPTION 'Work was logged after the last quality check; check again';
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET status = 'completed', completed_at = timezone('utc', now()), completed_by = auth.uid()
    WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
