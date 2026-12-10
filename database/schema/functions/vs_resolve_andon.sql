-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_andon_calls.sql

-- create "vs_resolve_andon" function
CREATE FUNCTION "vs_resolve_andon" ("p_call" uuid, "p_resolution" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  at TIMESTAMPTZ := timezone('utc', now());
BEGIN
  IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
    RAISE EXCEPTION 'You are not allowed to respond to andon calls';
  END IF;
  IF p_resolution IS NULL OR btrim(p_resolution) = '' THEN
    RAISE EXCEPTION 'Say how the call was resolved';
  END IF;
  UPDATE vs_andon_calls
     SET acknowledged_at = COALESCE(acknowledged_at, at), acknowledged_by = COALESCE(acknowledged_by, auth.uid()),
         resolved_at = at, resolved_by = auth.uid(), resolution = btrim(p_resolution)
   WHERE id = p_call AND resolved_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Andon call not found, or already resolved'; END IF;
END;
$$;
