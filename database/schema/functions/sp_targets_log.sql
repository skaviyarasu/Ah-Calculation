-- atlas:import ../tables/sp_target_history.sql

-- create "sp_targets_log" function
CREATE FUNCTION "sp_targets_log" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO sp_target_history (owner_id, month, new_kwh, new_revenue, new_lfp_kwh, new_nmc_kwh, changed_by)
    VALUES (NEW.owner_id, NEW.month, NEW.kwh_target, NEW.revenue_target, NEW.lfp_kwh, NEW.nmc_kwh, auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    IF (NEW.kwh_target, NEW.revenue_target, NEW.lfp_kwh, NEW.nmc_kwh) IS DISTINCT FROM (OLD.kwh_target, OLD.revenue_target, OLD.lfp_kwh, OLD.nmc_kwh) THEN
      INSERT INTO sp_target_history (owner_id, month, old_kwh, new_kwh, old_revenue, new_revenue, old_lfp_kwh, new_lfp_kwh, old_nmc_kwh, new_nmc_kwh, changed_by)
      VALUES (NEW.owner_id, NEW.month, OLD.kwh_target, NEW.kwh_target, OLD.revenue_target, NEW.revenue_target, OLD.lfp_kwh, NEW.lfp_kwh, OLD.nmc_kwh, NEW.nmc_kwh, auth.uid());
    END IF;
  ELSE
    INSERT INTO sp_target_history (owner_id, month, old_kwh, old_revenue, old_lfp_kwh, old_nmc_kwh, changed_by)
    VALUES (OLD.owner_id, OLD.month, OLD.kwh_target, OLD.revenue_target, OLD.lfp_kwh, OLD.nmc_kwh, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;
