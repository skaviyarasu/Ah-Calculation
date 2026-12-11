-- create "vs_job_card_problems_analysis_guard" function
CREATE FUNCTION "vs_job_card_problems_analysis_guard" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF current_setting('vehicle_service.analysis', TRUE) = 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.analysis_technician_id := NULL; NEW.analysis_started_at := NULL; NEW.analysis_done_at := NULL; NEW.findings := NULL;
    RETURN NEW;
  END IF;
  IF NEW.analysis_started_at IS DISTINCT FROM OLD.analysis_started_at OR NEW.analysis_done_at IS DISTINCT FROM OLD.analysis_done_at
     OR NEW.findings IS DISTINCT FROM OLD.findings OR NEW.analysis_technician_id IS DISTINCT FROM OLD.analysis_technician_id THEN
    RAISE EXCEPTION 'Use Start / Finish analysis on the problem';
  END IF;
  IF OLD.analysis_started_at IS NOT NULL AND (NEW.needs_analysis IS DISTINCT FROM OLD.needs_analysis OR NEW.analysis_hours IS DISTINCT FROM OLD.analysis_hours) THEN
    RAISE EXCEPTION 'The analysis has started; its need and time budget can no longer change';
  END IF;
  RETURN NEW;
END;
$$;
