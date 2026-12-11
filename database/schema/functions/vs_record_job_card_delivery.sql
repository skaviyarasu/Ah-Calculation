-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_handovers.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_record_job_card_delivery" function
CREATE FUNCTION "vs_record_job_card_delivery" ("p_job_card" uuid, "p_delivered_at" timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to record deliveries';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status = 'open' THEN RAISE EXCEPTION 'Mark the job card completed before recording the delivery'; END IF;
  -- KAN-113: the delivery is fixed once the job card is closed.
  IF card.status = 'closed' THEN
    RAISE EXCEPTION 'The job card is closed; an administrator must reopen it to change the delivery';
  END IF;
  IF p_delivered_at IS NOT NULL AND p_delivered_at < card.received_at THEN
    RAISE EXCEPTION 'The delivery cannot be before the vehicle was received';
  END IF;
  IF p_delivered_at IS NOT NULL AND p_delivered_at > timezone('utc', now()) + INTERVAL '5 minutes' THEN
    RAISE EXCEPTION 'The delivery cannot be in the future';
  END IF;
  -- KAN-101: the handover is recorded first.
  IF p_delivered_at IS NOT NULL AND card.delivered_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM vs_job_card_handovers WHERE job_card_id = card.id) THEN
    RAISE EXCEPTION 'Record the handover (work explained, old parts shown, advice given) first';
  END IF;

  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards
     SET delivered_at = p_delivered_at,
         delivered_by = CASE WHEN p_delivered_at IS NULL THEN NULL ELSE auth.uid() END
   WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
