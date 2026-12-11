-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_service_types.sql

-- create "vs_job_card_follow_schedule" function
CREATE FUNCTION "vs_job_card_follow_schedule" ("p_job_card" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  phases text[];
  pos integer;
  unscheduled integer;
BEGIN
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF card.status <> 'open' THEN RETURN; END IF;
  SELECT t.phases INTO phases FROM vs_service_types t WHERE t.id = card.service_type_id;
  SELECT count(*) INTO unscheduled FROM vs_job_card_problems
   WHERE job_card_id = card.id AND approval = 'approved' AND status = 'open' AND planned_start_at IS NULL;
  pos := array_position(phases, card.phase);
  IF pos IS NULL THEN RETURN; END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  IF card.phase = 'planning' AND phases[pos + 1] = 'scheduled' AND unscheduled = 0
     AND EXISTS (SELECT 1 FROM vs_job_card_problems WHERE job_card_id = card.id AND approval = 'approved' AND planned_start_at IS NOT NULL) THEN
    UPDATE vs_job_cards SET phase = 'scheduled' WHERE id = card.id;
  ELSIF card.phase = 'scheduled' AND pos > 1 AND phases[pos - 1] = 'planning' AND unscheduled > 0 THEN
    UPDATE vs_job_cards SET phase = 'planning' WHERE id = card.id;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
