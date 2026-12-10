-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_andon_calls.sql

-- create "vs_acknowledge_andon" function
CREATE FUNCTION "vs_acknowledge_andon" ("p_call" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
    RAISE EXCEPTION 'You are not allowed to respond to andon calls';
  END IF;
  UPDATE vs_andon_calls SET acknowledged_at = timezone('utc', now()), acknowledged_by = auth.uid()
   WHERE id = p_call AND acknowledged_at IS NULL AND resolved_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Andon call not found, or already answered'; END IF;
END;
$$;
