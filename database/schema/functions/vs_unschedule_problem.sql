-- atlas:import vehicle_service_can.sql
-- atlas:import vs_job_card_follow_schedule.sql
-- atlas:import ../tables/vs_job_card_problems.sql

-- create "vs_unschedule_problem" function
CREATE FUNCTION "vs_unschedule_problem" ("p_problem" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  prob vs_job_card_problems%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to schedule work';
  END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Problem not found'; END IF;
  PERFORM set_config('vehicle_service.schedule', 'on', TRUE);
  UPDATE vs_job_card_problems SET planned_start_at = NULL, planned_end_at = NULL WHERE id = prob.id;
  PERFORM set_config('vehicle_service.schedule', 'off', TRUE);
  PERFORM vs_job_card_follow_schedule(prob.job_card_id);
END;
$$;
