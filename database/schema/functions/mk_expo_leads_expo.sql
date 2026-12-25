-- atlas:import ../tables/mk_expos.sql

-- create "mk_expo_leads_expo" function
CREATE FUNCTION "mk_expo_leads_expo" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  e mk_expos%ROWTYPE;
BEGIN
  IF NEW.expo_id IS NULL OR (TG_OP = 'UPDATE' AND NEW.expo_id IS NOT DISTINCT FROM OLD.expo_id) THEN
    RETURN NEW;
  END IF;
  SELECT * INTO e FROM mk_expos WHERE id = NEW.expo_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This expo is not in the list.' USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF NOT e.active THEN
    RAISE EXCEPTION 'This expo is closed. Pick an open expo, or ask the marketing admin to open it again.' USING ERRCODE = 'check_violation';
  END IF;
  NEW.event_name := e.name;
  RETURN NEW;
END;
$$;
-- set comment to function: "mk_expo_leads_expo"
COMMENT ON FUNCTION "mk_expo_leads_expo" IS 'KAN-235: a lead given an expo takes its name as event_name; a closed expo takes no new leads (leads already there keep it).';
