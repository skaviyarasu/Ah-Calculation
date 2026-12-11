-- atlas:import vs_my_technician_id.sql

-- create "vs_job_card_checks_before_write" function
CREATE FUNCTION "vs_job_card_checks_before_write" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.result IS DISTINCT FROM OLD.result THEN
    IF NEW.result IS NULL THEN
      NEW.checked_by := NULL;
      NEW.checked_at := NULL;
      NEW.technician_id := NULL;
    ELSE
      NEW.checked_by := auth.uid();
      NEW.checked_at := timezone('utc', now());
      -- KAN-110: the technician linked to the login, when a technician answers.
      NEW.technician_id := vs_my_technician_id();
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
