-- atlas:import vs_job_card_not_ready.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_service_types.sql

-- create "vs_job_card_stage_logs_start_service" function
CREATE FUNCTION "vs_job_card_stage_logs_start_service" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  phases text[];
  pos integer;
  n integer;
BEGIN
  SELECT * INTO card FROM vs_job_cards WHERE id = NEW.job_card_id FOR UPDATE;
  IF card.status <> 'open' OR card.phase <> 'scheduled' THEN RETURN NULL; END IF;
  SELECT t.phases INTO phases FROM vs_service_types t WHERE t.id = card.service_type_id;
  pos := array_position(phases, 'scheduled');
  IF pos IS NULL OR phases[pos + 1] IS DISTINCT FROM 'in_service' THEN RETURN NULL; END IF;
  n := vs_job_card_not_ready(card.id);
  IF n > 0 THEN
    RAISE EXCEPTION 'Not ready to start: % problem(s) still wait for spares, outsourced work or the customer''s decision', n;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET phase = 'in_service' WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
  RETURN NULL;
END;
$$;
