-- atlas:import mk_can.sql
-- atlas:import mk_is_member.sql

-- create "mk_expo_leads_stamp" function
CREATE FUNCTION "mk_expo_leads_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    IF NOT mk_can('admin_marketing') THEN
      RAISE EXCEPTION 'An expo lead stays with the member who recorded it; only the marketing admin gives it to another member.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT mk_is_member(NEW.owner_id) THEN
      RAISE EXCEPTION 'An expo lead can only go to a marketing member.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.assigned_by := auth.uid();
    NEW.assigned_at := timezone('utc'::text, now());
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.status_changed_at := timezone('utc'::text, now());
  END IF;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;
