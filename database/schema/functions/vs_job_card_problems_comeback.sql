-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_problem_types.sql
-- atlas:import ../tables/vs_service_types.sql

-- create "vs_job_card_problems_comeback" function
CREATE FUNCTION "vs_job_card_problems_comeback" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  window_days integer;
  match uuid;
BEGIN
  IF current_setting('vehicle_service.comeback', true) = 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.comeback_of_problem_id := NULL; NEW.comeback_state := NULL; NEW.comeback_note := NULL;
    NEW.comeback_decided_at := NULL; NEW.comeback_decided_by := NULL;
  ELSIF NEW.comeback_of_problem_id IS DISTINCT FROM OLD.comeback_of_problem_id OR NEW.comeback_state IS DISTINCT FROM OLD.comeback_state
     OR NEW.comeback_note IS DISTINCT FROM OLD.comeback_note OR NEW.comeback_decided_at IS DISTINCT FROM OLD.comeback_decided_at
     OR NEW.comeback_decided_by IS DISTINCT FROM OLD.comeback_decided_by THEN
    RAISE EXCEPTION 'Confirm or dismiss a comeback with vs_decide_comeback';
  END IF;
  -- Decided comebacks stay as they are; otherwise (re)match on insert or a type change.
  IF NEW.comeback_state IN ('confirmed', 'dismissed') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.problem_type_id IS NOT DISTINCT FROM OLD.problem_type_id THEN RETURN NEW; END IF;
  match := NULL;
  -- KAN-126 / KAN-127: the general service package and the field visit charge repeat by design; never a comeback.
  IF NEW.problem_type_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vs_problem_types t WHERE t.id = NEW.problem_type_id AND (t.is_package OR t.is_field_fee)) THEN
    SELECT * INTO card FROM vs_job_cards WHERE id = NEW.job_card_id;
    SELECT t.comeback_days INTO window_days FROM vs_service_types t WHERE t.id = card.service_type_id;
    IF card.vehicle_id IS NOT NULL OR card.unit_id IS NOT NULL THEN
      SELECT p.id INTO match
        FROM vs_job_card_problems p JOIN vs_job_cards e ON e.id = p.job_card_id
       WHERE e.id <> card.id
         AND p.problem_type_id = NEW.problem_type_id
         AND p.approval = 'approved'
         AND e.delivered_at IS NOT NULL
         AND e.delivered_at <= card.received_at
         AND e.delivered_at >= card.received_at - make_interval(days => COALESCE(window_days, 30))
         AND ((card.vehicle_id IS NOT NULL AND e.vehicle_id = card.vehicle_id) OR (card.unit_id IS NOT NULL AND e.unit_id = card.unit_id))
       ORDER BY e.delivered_at DESC
       LIMIT 1;
    END IF;
  END IF;
  NEW.comeback_of_problem_id := match;
  NEW.comeback_state := CASE WHEN match IS NULL THEN NULL ELSE 'suggested' END;
  RETURN NEW;
END;
$$;
