-- atlas:import ../tables/sp_activity_reschedules.sql
-- atlas:import ../tables/sp_activities.sql

-- create "sp_activities_log_reschedule" function
CREATE FUNCTION "sp_activities_log_reschedule" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NEW.due_on IS DISTINCT FROM OLD.due_on THEN
    INSERT INTO sp_activity_reschedules (activity_id, owner_id, old_due_on, new_due_on, reason, changed_by)
    VALUES (NEW.id, NEW.owner_id, OLD.due_on, NEW.due_on, btrim(current_setting('sp.reschedule_reason', true)), auth.uid());
  END IF;
  RETURN NULL;
END;
$$;
