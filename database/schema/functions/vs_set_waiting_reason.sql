-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_waits.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_waiting_reasons.sql

-- create "vs_set_waiting_reason" function
CREATE FUNCTION "vs_set_waiting_reason" ("p_job_card" uuid, "p_reason" uuid, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to record why a job card is waiting';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'Only an open job card can be waiting'; END IF;
  IF p_reason IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vs_waiting_reasons WHERE id = p_reason AND active) THEN
    RAISE EXCEPTION 'Pick an active waiting reason';
  END IF;
  UPDATE vs_job_card_waits SET ended_at = timezone('utc', now()) WHERE job_card_id = p_job_card AND ended_at IS NULL;
  IF p_reason IS NOT NULL THEN
    INSERT INTO vs_job_card_waits (job_card_id, reason_id, note) VALUES (p_job_card, p_reason, NULLIF(btrim(p_note), ''));
  END IF;
END;
$$;
