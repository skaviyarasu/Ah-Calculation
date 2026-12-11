-- atlas:import ../tables/vs_job_card_problems.sql

-- create "vs_job_card_stage_logs_problem_approval" function
CREATE FUNCTION "vs_job_card_stage_logs_problem_approval" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NEW.problem_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.problem_id IS DISTINCT FROM OLD.problem_id)
     AND EXISTS (SELECT 1 FROM vs_job_card_problems p WHERE p.id = NEW.problem_id AND p.approval = 'declined') THEN
    RAISE EXCEPTION 'The customer declined this problem; it is advised work only';
  END IF;
  RETURN NEW;
END;
$$;
