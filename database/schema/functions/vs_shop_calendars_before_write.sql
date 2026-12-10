-- create "vs_shop_calendars_before_write" function
CREATE FUNCTION "vs_shop_calendars_before_write" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.branch_id IS NULL THEN RAISE EXCEPTION 'The default shop calendar can''t be deleted'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.branch_id IS DISTINCT FROM OLD.branch_id THEN
    RAISE EXCEPTION 'A calendar can''t move to another branch';
  END IF;
  BEGIN
    PERFORM now() AT TIME ZONE NEW.time_zone;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Unknown time zone: %', NEW.time_zone;
  END;
  RETURN NEW;
END;
$$;
