-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_stages.sql
-- atlas:import ../tables/vs_technician_service_types.sql

-- create "vs_job_card_stage_logs_service_type_check" function
CREATE FUNCTION "vs_job_card_stage_logs_service_type_check" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  type_id UUID;
BEGIN
  SELECT service_type_id INTO type_id FROM vs_job_cards WHERE id = NEW.job_card_id;
  IF (TG_OP = 'INSERT' OR NEW.stage_id IS DISTINCT FROM OLD.stage_id)
     AND NOT EXISTS (SELECT 1 FROM vs_stages s WHERE s.id = NEW.stage_id AND s.service_type_id = type_id) THEN
    RAISE EXCEPTION 'This stage belongs to another service type';
  END IF;
  IF NEW.technician_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.technician_id IS DISTINCT FROM OLD.technician_id)
     AND NOT EXISTS (SELECT 1 FROM vs_technician_service_types x WHERE x.technician_id = NEW.technician_id AND x.service_type_id = type_id) THEN
    RAISE EXCEPTION 'This technician does not work on this service type';
  END IF;
  RETURN NEW;
END;
$$;
