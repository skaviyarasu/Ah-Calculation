-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_delivery_revisions.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_revise_job_card_delivery" function
CREATE FUNCTION "vs_revise_job_card_delivery" ("p_job_card" uuid, "p_revised_at" timestamptz, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  current_promise TIMESTAMPTZ;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to revise delivery dates';
  END IF;
  IF p_revised_at IS NULL THEN RAISE EXCEPTION 'Enter the revised delivery date'; END IF;
  IF p_reason IS NULL OR trim(p_reason) = '' THEN RAISE EXCEPTION 'Enter the reason for the revision'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.delivered_at IS NOT NULL THEN RAISE EXCEPTION 'The vehicle has already been delivered'; END IF;
  IF card.status = 'closed' THEN RAISE EXCEPTION 'The job card is closed'; END IF;
  current_promise := COALESCE(card.revised_delivery_at, card.firm_delivery_at, card.expected_delivery_at);
  IF current_promise IS NULL THEN
    RAISE EXCEPTION 'Set the expected delivery date first (edit the job card details)';
  END IF;
  IF p_revised_at = current_promise THEN
    RAISE EXCEPTION 'The revised date is the same as the current one';
  END IF;

  INSERT INTO vs_job_card_delivery_revisions (job_card_id, previous_delivery_at, revised_delivery_at, reason, revised_by)
  VALUES (card.id, current_promise, p_revised_at, trim(p_reason), auth.uid());

  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET revised_delivery_at = p_revised_at WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
