-- atlas:import sp_is_salesperson.sql

-- create "sp_leads_stamp" function
CREATE FUNCTION "sp_leads_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    IF NOT sp_is_salesperson(NEW.owner_id) THEN
      RAISE EXCEPTION 'A lead can only belong to a salesperson (Sales role or admin).' USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'UPDATE' THEN
      NEW.assigned_by := auth.uid();
      NEW.assigned_at := timezone('utc'::text, now());
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := timezone('utc'::text, now());
  END IF;
  RETURN NEW;
END;
$$;
