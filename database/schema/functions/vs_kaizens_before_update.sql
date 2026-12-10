-- atlas:import ../tables/vs_kaizen_countermeasures.sql

-- create "vs_kaizens_before_update" function
CREATE FUNCTION "vs_kaizens_before_update" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  pending INTEGER;
BEGIN
  IF OLD.closed_at IS NOT NULL AND NEW.closed_at IS NOT NULL THEN
    RAISE EXCEPTION 'The record is closed; reopen it to change it';
  END IF;
  IF OLD.closed_at IS NULL AND NEW.closed_at IS NOT NULL THEN
    IF NEW.root_cause IS NULL OR btrim(NEW.root_cause) = '' THEN
      RAISE EXCEPTION 'Give the root cause before closing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM vs_kaizen_countermeasures WHERE kaizen_id = NEW.id) THEN
      RAISE EXCEPTION 'Add a countermeasure before closing';
    END IF;
    SELECT count(*) INTO pending FROM vs_kaizen_countermeasures WHERE kaizen_id = NEW.id AND checked_at IS NULL;
    IF pending > 0 THEN
      RAISE EXCEPTION 'Every countermeasure must be done and checked before closing (% not checked)', pending;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM vs_kaizen_countermeasures WHERE kaizen_id = NEW.id AND effective) THEN
      RAISE EXCEPTION 'No countermeasure was effective; add another before closing';
    END IF;
    NEW.closed_by := auth.uid();
  END IF;
  IF NEW.closed_at IS NULL THEN
    NEW.closed_by := NULL;
    NEW.close_note := NULL;
  END IF;
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;
