-- create "vs_job_card_checks_before_write" function
CREATE FUNCTION "vs_job_card_checks_before_write" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.result IS DISTINCT FROM OLD.result THEN
    IF NEW.result IS NULL THEN
      NEW.checked_by := NULL;
      NEW.checked_at := NULL;
    ELSE
      NEW.checked_by := auth.uid();
      NEW.checked_at := timezone('utc', now());
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
