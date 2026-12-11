-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_customer_contacts.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_log_follow_up" function
CREATE FUNCTION "vs_log_follow_up" ("p_job_card" uuid, "p_channel" text, "p_reached" boolean, "p_outcome" text, "p_note" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  contact_id uuid;
BEGIN
  IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
    RAISE EXCEPTION 'You are not allowed to log customer contacts';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.delivered_at IS NULL THEN RAISE EXCEPTION 'A follow-up is after the delivery'; END IF;
  IF p_reached IS NULL THEN RAISE EXCEPTION 'Say whether the customer was reached'; END IF;
  IF p_reached AND p_outcome IS NULL THEN RAISE EXCEPTION 'Say whether all is well'; END IF;
  IF NOT p_reached THEN p_outcome := NULL; END IF;
  IF p_note IS NULL OR btrim(p_note) = '' THEN RAISE EXCEPTION 'Note what the customer said'; END IF;
  INSERT INTO vs_customer_contacts (job_card_id, channel, reached, note, purpose, outcome)
  VALUES (p_job_card, p_channel, p_reached, btrim(p_note), 'follow_up', p_outcome)
  RETURNING id INTO contact_id;
  RETURN contact_id;
END;
$$;
