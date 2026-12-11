-- atlas:import vehicle_service_can.sql
-- atlas:import vs_my_technician_id.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_set_my_problem_status" function
CREATE FUNCTION "vs_set_my_problem_status" ("p_problem" uuid, "p_status" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  prob record;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  IF p_status NOT IN ('fixed', 'not_fixed') THEN RAISE EXCEPTION 'Mark the problem fixed or not fixed'; END IF;
  SELECT p.technician_id, p.status, jc.status AS card_status INTO prob
    FROM vs_job_card_problems p JOIN vs_job_cards jc ON jc.id = p.job_card_id
   WHERE p.id = p_problem;
  IF NOT FOUND THEN RAISE EXCEPTION 'Problem not found'; END IF;
  IF me IS NULL OR prob.technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This problem is not assigned to you'; END IF;
  IF prob.card_status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  IF prob.status <> 'open' THEN RAISE EXCEPTION 'This problem is already finished'; END IF;
  IF EXISTS (SELECT 1 FROM vs_job_card_stage_logs WHERE problem_id = p_problem AND ended_at IS NULL) THEN
    RAISE EXCEPTION 'Finish the running stage first';
  END IF;
  UPDATE vs_job_card_problems SET status = p_status WHERE id = p_problem;
END;
$$;
-- set comment to function: "vs_set_my_problem_status"
COMMENT ON FUNCTION "vs_set_my_problem_status" IS 'A technician marks a problem assigned to them fixed or not fixed (KAN-106 My work).';
