-- atlas:import vehicle_service_can.sql
-- atlas:import vs_job_card_status.sql
-- atlas:import ../tables/vs_deviation_reasons.sql
-- atlas:import ../tables/vs_job_card_deviations.sql

-- create "vs_explain_deviation" function
CREATE FUNCTION "vs_explain_deviation" ("p_deviation" uuid, "p_reason" uuid, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  dev vs_job_card_deviations%ROWTYPE;
BEGIN
  IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
    RAISE EXCEPTION 'You are not allowed to explain deviations';
  END IF;
  SELECT * INTO dev FROM vs_job_card_deviations WHERE id = p_deviation FOR UPDATE;
  IF dev.id IS NULL THEN RAISE EXCEPTION 'Deviation not found'; END IF;
  IF vs_job_card_status(dev.job_card_id) = 'closed' THEN
    RAISE EXCEPTION 'The job card is closed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_deviation_reasons WHERE id = p_reason AND active) THEN
    RAISE EXCEPTION 'Pick a reason';
  END IF;
  IF p_note IS NULL OR btrim(p_note) = '' THEN
    RAISE EXCEPTION 'Add a note explaining the deviation';
  END IF;
  UPDATE vs_job_card_deviations
     SET reason_id = p_reason, note = btrim(p_note), explained_by = auth.uid(), explained_at = timezone('utc', now())
   WHERE id = p_deviation;
END;
$$;
