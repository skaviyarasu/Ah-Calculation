-- create "vs_job_card_problems_schedule_guard" function
CREATE FUNCTION "vs_job_card_problems_schedule_guard" () RETURNS trigger LANGUAGE plpgsql SET "search_path" = public AS $$
BEGIN
  IF current_setting('vehicle_service.schedule', true) = 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.planned_start_at := NULL;
    NEW.planned_end_at := NULL;
  ELSIF NEW.planned_start_at IS DISTINCT FROM OLD.planned_start_at OR NEW.planned_end_at IS DISTINCT FROM OLD.planned_end_at THEN
    RAISE EXCEPTION 'Schedule a problem with vs_schedule_problem';
  END IF;
  RETURN NEW;
END;
$$;
