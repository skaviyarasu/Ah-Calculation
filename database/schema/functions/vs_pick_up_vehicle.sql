-- atlas:import vs_field_card_for_me.sql
-- atlas:import ../tables/vs_signatures.sql

-- create "vs_pick_up_vehicle" function
CREATE FUNCTION "vs_pick_up_vehicle" ("p_job_card" uuid, "p_reason" text, "p_signer_name" text, "p_signature" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE := vs_field_card_for_me(p_job_card);
BEGIN
  IF card.picked_up_at IS NOT NULL THEN RAISE EXCEPTION 'The vehicle was already picked up'; END IF;
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN RAISE EXCEPTION 'Say why the vehicle is picked up (what could not be done on site)'; END IF;
  IF (p_signature IS NULL) <> (p_signer_name IS NULL OR btrim(p_signer_name) = '') THEN
    RAISE EXCEPTION 'A signature needs the name of the person who signed';
  END IF;
  IF p_signature IS NOT NULL THEN
    INSERT INTO vs_signatures (job_card_id, purpose, signer_name, image)
    VALUES (card.id, 'pick_up', btrim(p_signer_name), p_signature);
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET picked_up_at = timezone('utc', now()), picked_up_by = auth.uid(), pick_up_reason = btrim(p_reason)
   WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
-- set comment to function: "vs_pick_up_vehicle"
COMMENT ON FUNCTION "vs_pick_up_vehicle" IS 'Field service not solved on site: records that the vehicle is picked up to the shop on the same job card, with the reason and, if the customer is there, their signature (KAN-127).';
