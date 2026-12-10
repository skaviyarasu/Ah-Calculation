-- atlas:import ../tables/vs_kaizens.sql

-- create "vs_kaizen_countermeasures_before_write" function
CREATE FUNCTION "vs_kaizen_countermeasures_before_write" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM vs_kaizens WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.kaizen_id ELSE NEW.kaizen_id END AND closed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'The record is closed; reopen it to change it';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  -- Undoing "done" clears the check too.
  IF NEW.done_at IS NULL THEN
    NEW.checked_at := NULL;
    NEW.effective := NULL;
  END IF;
  RETURN NEW;
END;
$$;
