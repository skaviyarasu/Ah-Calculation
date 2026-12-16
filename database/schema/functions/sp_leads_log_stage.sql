-- atlas:import ../tables/sp_lead_stage_log.sql

-- create "sp_leads_log_stage" function
CREATE FUNCTION "sp_leads_log_stage" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO sp_lead_stage_log (lead_id, from_stage, to_stage, lost_reason, changed_by)
    VALUES (NEW.id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.stage END, NEW.stage, NEW.lost_reason, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;
