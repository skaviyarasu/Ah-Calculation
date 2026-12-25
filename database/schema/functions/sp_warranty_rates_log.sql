-- atlas:import ../tables/sp_rate_history.sql

-- create "sp_warranty_rates_log" function
CREATE FUNCTION "sp_warranty_rates_log" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO sp_rate_history (chemistry, warranty_id, old_rate, new_rate, changed_by) VALUES (NEW.chemistry, NEW.warranty_id, NULL, NEW.rate_per_wh, auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.rate_per_wh IS DISTINCT FROM OLD.rate_per_wh THEN
      INSERT INTO sp_rate_history (chemistry, warranty_id, old_rate, new_rate, changed_by) VALUES (NEW.chemistry, NEW.warranty_id, OLD.rate_per_wh, NEW.rate_per_wh, auth.uid());
    END IF;
  ELSE
    INSERT INTO sp_rate_history (chemistry, warranty_id, old_rate, new_rate, changed_by) VALUES (OLD.chemistry, OLD.warranty_id, OLD.rate_per_wh, NULL, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;
