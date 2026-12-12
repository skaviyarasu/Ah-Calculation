-- atlas:import vs_job_card_is_mine.sql
-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_andon_calls.sql
-- atlas:import ../tables/vs_deviation_reasons.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_raise_andon" function
CREATE FUNCTION "vs_raise_andon" ("p_job_card" uuid, "p_problem" uuid, "p_reason" uuid, "p_note" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card_status TEXT;
  call_id UUID;
BEGIN
  IF NOT (vehicle_service_can('view_job_cards') OR (vehicle_service_can('record_own_work') AND vs_job_card_is_mine(p_job_card))) THEN
    RAISE EXCEPTION 'You are not allowed to raise an andon';
  END IF;
  SELECT status INTO card_status FROM vs_job_cards WHERE id = p_job_card;
  IF card_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card_status = 'closed' THEN RAISE EXCEPTION 'The job card is closed'; END IF;
  IF p_problem IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vs_job_card_problems WHERE id = p_problem AND job_card_id = p_job_card) THEN
    RAISE EXCEPTION 'The problem is not on this job card';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_deviation_reasons WHERE id = p_reason AND active) THEN
    RAISE EXCEPTION 'Pick a reason';
  END IF;
  INSERT INTO vs_andon_calls (job_card_id, problem_id, reason_id, note)
  VALUES (p_job_card, p_problem, p_reason, NULLIF(btrim(p_note), ''))
  RETURNING id INTO call_id;
  RETURN call_id;
END;
$$;
