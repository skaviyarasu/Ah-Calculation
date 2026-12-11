-- atlas:import ../tables/vs_job_card_problems.sql

-- create "vs_job_card_charges_problem_approval" function
CREATE FUNCTION "vs_job_card_charges_problem_approval" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  a TEXT;
BEGIN
  SELECT approval INTO a FROM vs_job_card_problems WHERE id = NEW.problem_id;
  IF a = 'declined' THEN RAISE EXCEPTION 'The customer declined this problem; it is advised work only'; END IF;
  IF a = 'pending' THEN RAISE EXCEPTION 'Record the customer''s approval of this problem before charging it'; END IF;
  RETURN NEW;
END;
$$;
