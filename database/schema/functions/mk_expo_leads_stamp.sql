-- atlas:import mk_can.sql
-- atlas:import mk_is_member.sql

-- create "mk_expo_leads_stamp" function
CREATE FUNCTION "mk_expo_leads_stamp" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- KAN-228: a lead handed to Sales stays as it was (only the link is cleared when Sales removes its lead)
  IF OLD.handed_over_at IS NOT NULL AND (to_jsonb(NEW) - 'sales_lead_id' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'sales_lead_id' - 'updated_at') THEN
    RAISE EXCEPTION 'This lead was handed to Sales and cannot be changed.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    -- KAN-257: the owner may give own leads, but only through mk_give_expo_leads (which sets mk.giving)
    IF NOT (mk_can('admin_marketing') OR (coalesce(current_setting('mk.giving', true), '') = 'on' AND OLD.owner_id IS NOT DISTINCT FROM auth.uid())) THEN
      RAISE EXCEPTION 'An expo lead stays with its owner; the owner or the marketing admin gives it to another member.' USING ERRCODE = 'check_violation';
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
