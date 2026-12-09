-- atlas:import ../tables/vs_job_card_problems.sql

-- create "vs_job_card_child_matches_problem" function
CREATE FUNCTION "vs_job_card_child_matches_problem" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.problem_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM vs_job_card_problems p WHERE p.id = NEW.problem_id AND p.job_card_id = NEW.job_card_id
  ) THEN
    RAISE EXCEPTION 'The problem does not belong to this job card';
  END IF;
  RETURN NEW;
END;
$$;
