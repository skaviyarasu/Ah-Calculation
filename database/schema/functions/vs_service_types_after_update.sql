-- atlas:import vs_fit_phase.sql
-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_service_types_after_update" function
CREATE FUNCTION "vs_service_types_after_update" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  -- A phase taken out of the type: its open job cards move on to the next phase the type uses.
  IF NEW.phases IS DISTINCT FROM OLD.phases THEN
    PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
    UPDATE vs_job_cards SET phase = vs_fit_phase(NEW.phases, phase)
    WHERE service_type_id = NEW.id AND status = 'open' AND NOT (phase = ANY (NEW.phases));
    PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
  END IF;
  RETURN NEW;
END;
$$;
