-- atlas:import vs_refresh_job_card_deviations.sql
-- atlas:import ../tables/vs_job_card_phase_log.sql

-- create "vs_job_cards_track_phase" function
CREATE FUNCTION "vs_job_cards_track_phase" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  at TIMESTAMPTZ := timezone('utc', now());
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO vs_job_card_phase_log (job_card_id, phase, entered_at) VALUES (NEW.id, NEW.phase, NEW.created_at);
    RETURN NULL;
  END IF;

  IF OLD.status = 'open' AND NEW.status <> 'open' THEN
    UPDATE vs_job_card_phase_log SET left_at = at WHERE job_card_id = NEW.id AND left_at IS NULL;
  ELSIF OLD.status <> 'open' AND NEW.status = 'open' THEN
    INSERT INTO vs_job_card_phase_log (job_card_id, phase, entered_at) VALUES (NEW.id, NEW.phase, at);
  ELSIF NEW.status = 'open' AND NEW.phase IS DISTINCT FROM OLD.phase THEN
    UPDATE vs_job_card_phase_log SET left_at = at WHERE job_card_id = NEW.id AND left_at IS NULL;
    INSERT INTO vs_job_card_phase_log (job_card_id, phase, entered_at) VALUES (NEW.id, NEW.phase, at);
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status OR NEW.phase IS DISTINCT FROM OLD.phase
     OR NEW.delivered_at IS DISTINCT FROM OLD.delivered_at
     OR NEW.expected_delivery_at IS DISTINCT FROM OLD.expected_delivery_at
     OR NEW.firm_delivery_at IS DISTINCT FROM OLD.firm_delivery_at
     OR NEW.revised_delivery_at IS DISTINCT FROM OLD.revised_delivery_at THEN
    PERFORM vs_refresh_job_card_deviations(NEW.id);
  END IF;
  RETURN NULL;
END;
$$;
