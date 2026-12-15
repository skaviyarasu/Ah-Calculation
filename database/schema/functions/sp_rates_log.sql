-- atlas:import ../tables/sp_rate_history.sql

-- create "sp_rates_log" function
CREATE FUNCTION "sp_rates_log" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO sp_rate_history (chemistry, old_rate, new_rate, old_gst_pct, new_gst_pct, changed_by)
    VALUES (NEW.chemistry, NULL, NEW.rate_per_kwh, NULL, NEW.gst_pct, auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.rate_per_kwh IS DISTINCT FROM OLD.rate_per_kwh OR NEW.gst_pct IS DISTINCT FROM OLD.gst_pct THEN
      INSERT INTO sp_rate_history (chemistry, old_rate, new_rate, old_gst_pct, new_gst_pct, changed_by)
      VALUES (NEW.chemistry, OLD.rate_per_kwh, NEW.rate_per_kwh, OLD.gst_pct, NEW.gst_pct, auth.uid());
    END IF;
  ELSE
    INSERT INTO sp_rate_history (chemistry, old_rate, new_rate, old_gst_pct, new_gst_pct, changed_by)
    VALUES (OLD.chemistry, OLD.rate_per_kwh, NULL, OLD.gst_pct, NULL, auth.uid());
  END IF;
  RETURN NULL;
END;
$$;
