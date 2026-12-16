-- atlas:import sp_is_salesperson.sql

-- create "sp_targets_stamp" function
CREATE FUNCTION "sp_targets_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT sp_is_salesperson(NEW.owner_id) THEN
    RAISE EXCEPTION 'A target can only be set for a salesperson (Sales role or admin).' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := timezone('utc'::text, now());
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;
