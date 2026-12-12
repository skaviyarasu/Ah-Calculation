-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_problem_types.sql
-- atlas:import ../tables/vs_technician_service_types.sql
-- atlas:import ../tables/vs_units.sql

-- create "vs_job_card_problems_service_type_check" function
CREATE FUNCTION "vs_job_card_problems_service_type_check" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  type_id UUID;
  card_kind TEXT;
  type_kind TEXT;
BEGIN
  SELECT c.service_type_id, u.kind INTO type_id, card_kind
    FROM vs_job_cards c LEFT JOIN vs_units u ON u.id = c.unit_id
   WHERE c.id = NEW.job_card_id;
  IF NEW.problem_type_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.problem_type_id IS DISTINCT FROM OLD.problem_type_id) THEN
    IF NOT EXISTS (SELECT 1 FROM vs_problem_types t WHERE t.id = NEW.problem_type_id AND t.service_type_id = type_id) THEN
      RAISE EXCEPTION 'This problem type belongs to another service type';
    END IF;
    SELECT t.unit_kind INTO type_kind FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
    IF type_kind IS NOT NULL AND type_kind IS DISTINCT FROM card_kind THEN
      RAISE EXCEPTION 'This problem type is for another kind of unit';
    END IF;
  END IF;
  IF NEW.technician_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.technician_id IS DISTINCT FROM OLD.technician_id)
     AND NOT EXISTS (SELECT 1 FROM vs_technician_service_types x WHERE x.technician_id = NEW.technician_id AND x.service_type_id = type_id) THEN
    RAISE EXCEPTION 'This technician does not work on this service type';
  END IF;
  RETURN NEW;
END;
$$;
