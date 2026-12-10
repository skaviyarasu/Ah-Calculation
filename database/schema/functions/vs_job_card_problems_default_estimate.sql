-- atlas:import ../tables/vs_problem_types.sql

-- create "vs_job_card_problems_default_estimate" function
CREATE FUNCTION "vs_job_card_problems_default_estimate" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.estimated_hours IS NULL AND NEW.problem_type_id IS NOT NULL THEN
    SELECT NULLIF(t.standard_hours, 0) INTO NEW.estimated_hours FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
  END IF;
  RETURN NEW;
END;
$$;
