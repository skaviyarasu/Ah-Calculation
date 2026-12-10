-- atlas:import vs_refresh_job_card_deviations.sql

-- create "vs_job_card_problems_after_estimate" function
CREATE FUNCTION "vs_job_card_problems_after_estimate" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  PERFORM vs_refresh_job_card_deviations(NEW.job_card_id);
  RETURN NULL;
END;
$$;
