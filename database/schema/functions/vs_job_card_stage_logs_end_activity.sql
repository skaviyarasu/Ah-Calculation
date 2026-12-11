-- atlas:import ../tables/vs_technician_activities.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql

-- create "vs_job_card_stage_logs_end_activity" function
CREATE FUNCTION "vs_job_card_stage_logs_end_activity" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NEW.technician_id IS NOT NULL AND NEW.ended_at IS NULL THEN
    UPDATE vs_technician_activities
       SET ended_at = GREATEST(started_at, LEAST(NEW.started_at, timezone('utc', now())))
     WHERE technician_id = NEW.technician_id AND ended_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;
