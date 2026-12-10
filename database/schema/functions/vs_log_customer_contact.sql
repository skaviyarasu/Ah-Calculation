-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_customer_contacts.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_log_customer_contact" function
CREATE FUNCTION "vs_log_customer_contact" ("p_job_card" uuid, "p_channel" text, "p_reached" boolean, "p_note" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card_status TEXT;
  contact_id UUID;
BEGIN
  IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
    RAISE EXCEPTION 'You are not allowed to log customer contacts';
  END IF;
  SELECT status INTO card_status FROM vs_job_cards WHERE id = p_job_card;
  IF card_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card_status = 'closed' THEN RAISE EXCEPTION 'The job card is closed'; END IF;
  IF p_reached IS NULL THEN RAISE EXCEPTION 'Say whether the customer was reached'; END IF;
  IF p_note IS NULL OR btrim(p_note) = '' THEN RAISE EXCEPTION 'Say what was told to the customer'; END IF;
  INSERT INTO vs_customer_contacts (job_card_id, channel, reached, note)
  VALUES (p_job_card, p_channel, p_reached, btrim(p_note))
  RETURNING id INTO contact_id;
  RETURN contact_id;
END;
$$;
