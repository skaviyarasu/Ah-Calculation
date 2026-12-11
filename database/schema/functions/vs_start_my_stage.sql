-- atlas:import vehicle_service_can.sql
-- atlas:import vs_my_technician_id.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_start_my_stage" function
CREATE FUNCTION "vs_start_my_stage" ("p_problem" uuid, "p_stage" uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  prob record;
  log_id uuid;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  IF me IS NULL THEN
    RAISE EXCEPTION 'Your login is not linked to a technician yet; ask the admin to link it in Service set-up';
  END IF;
  SELECT p.job_card_id, p.technician_id, p.status, jc.status AS card_status INTO prob
    FROM vs_job_card_problems p JOIN vs_job_cards jc ON jc.id = p.job_card_id
   WHERE p.id = p_problem;
  IF NOT FOUND THEN RAISE EXCEPTION 'Problem not found'; END IF;
  IF prob.technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This problem is not assigned to you'; END IF;
  IF prob.status <> 'open' THEN RAISE EXCEPTION 'This problem is already finished'; END IF;
  IF prob.card_status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  -- The stage-log triggers still check approval, the service type, one running stage per technician and the phase.
  INSERT INTO vs_job_card_stage_logs (job_card_id, stage_id, problem_id, technician_id)
  VALUES (prob.job_card_id, p_stage, p_problem, me)
  RETURNING id INTO log_id;
  RETURN log_id;
END;
$$;
-- set comment to function: "vs_start_my_stage"
COMMENT ON FUNCTION "vs_start_my_stage" IS 'A technician starts a stage on a problem assigned to them (KAN-106 My work).';
