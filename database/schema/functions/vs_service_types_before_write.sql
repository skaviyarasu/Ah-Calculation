-- atlas:import ../tables/vs_job_cards.sql

-- create "vs_service_types_before_write" function
CREATE FUNCTION "vs_service_types_before_write" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  all_phases CONSTANT TEXT[] := ARRAY['inspection', 'quotation', 'planning', 'scheduled', 'in_service'];
BEGIN
  NEW.name := trim(NEW.name);
  NEW.code := upper(trim(NEW.code));
  IF NEW.phases IS NULL OR cardinality(NEW.phases) = 0 THEN
    RAISE EXCEPTION 'A service type needs at least one phase';
  END IF;
  IF NOT NEW.phases <@ all_phases THEN
    RAISE EXCEPTION 'Unknown phase in %', NEW.phases;
  END IF;
  -- Keep the phases in process order, each once.
  NEW.phases := ARRAY(SELECT a.p FROM unnest(all_phases) WITH ORDINALITY AS a(p, i) WHERE a.p = ANY (NEW.phases) ORDER BY a.i);
  IF TG_OP = 'UPDATE' AND NEW.code IS DISTINCT FROM OLD.code
     AND EXISTS (SELECT 1 FROM vs_job_cards c WHERE c.service_type_id = OLD.id) THEN
    RAISE EXCEPTION 'The number prefix cannot change once % has job cards', OLD.name;
  END IF;
  RETURN NEW;
END;
$$;
