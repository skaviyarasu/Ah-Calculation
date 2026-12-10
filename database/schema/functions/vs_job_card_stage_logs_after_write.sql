-- atlas:import vs_refresh_job_card_deviations.sql

-- create "vs_job_card_stage_logs_after_write" function
CREATE FUNCTION "vs_job_card_stage_logs_after_write" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  PERFORM vs_refresh_job_card_deviations(COALESCE(NEW.job_card_id, OLD.job_card_id));
  RETURN NULL;
END;
$$;
