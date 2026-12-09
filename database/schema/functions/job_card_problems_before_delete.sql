-- atlas:import ../tables/job_card_spares.sql

-- create "job_card_problems_before_delete" function
CREATE FUNCTION "job_card_problems_before_delete" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM job_card_spares WHERE problem_id = OLD.id) THEN
    RAISE EXCEPTION 'Remove the spares of this problem before deleting it';
  END IF;
  RETURN OLD;
END;
$$;
