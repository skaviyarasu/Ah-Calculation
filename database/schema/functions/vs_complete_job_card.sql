-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_complete_job_card" function
CREATE FUNCTION "vs_complete_job_card" ("p_job_card" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  current_status TEXT;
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
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET status = 'completed', completed_at = timezone('utc', now()), completed_by = auth.uid()
    WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
