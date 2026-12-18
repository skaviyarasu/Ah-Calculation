-- atlas:import vs_is_service_admin.sql
-- atlas:import vehicle_service_can.sql
-- atlas:import vs_job_card_not_ready.sql
-- atlas:import ../tables/vs_job_card_checks.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_service_types.sql

-- create "vs_set_job_card_phase" function
CREATE FUNCTION "vs_set_job_card_phase" ("p_job_card" uuid, "p_phase" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  phases TEXT[];
  card vs_job_cards%ROWTYPE;
  cur INTEGER;
  target INTEGER;
  n INTEGER;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to change the phase of job cards';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The phase can only change while the job card is open'; END IF;
  SELECT t.phases INTO phases FROM vs_service_types t WHERE t.id = card.service_type_id;
  cur := array_position(phases, card.phase);
  target := array_position(phases, p_phase);
  IF target IS NULL THEN RAISE EXCEPTION 'This service type does not use the % phase', p_phase; END IF;
  IF cur IS NULL THEN RAISE EXCEPTION 'The job card is in a phase its service type no longer uses'; END IF;
  IF target = cur - 1 THEN
    IF NOT vs_is_service_admin() THEN
      RAISE EXCEPTION 'Only an administrator or a service admin can move a job card back a phase';
    END IF;
  ELSIF target = cur + 1 THEN
    IF card.phase = 'inspection' THEN
      SELECT count(*) INTO n FROM vs_job_card_problems WHERE job_card_id = p_job_card;
      IF n = 0 THEN RAISE EXCEPTION 'Add at least one problem first'; END IF;
      -- KAN-113: the problem type gives the estimate, checklist, comeback matching and skill data.
      SELECT count(*) INTO n FROM vs_job_card_problems WHERE job_card_id = p_job_card AND problem_type_id IS NULL;
      IF n > 0 THEN RAISE EXCEPTION 'Give every problem a problem type first (% without a type)', n; END IF;
      SELECT count(*) INTO n FROM vs_job_card_checks WHERE job_card_id = p_job_card AND result IS NULL;
      IF n > 0 THEN RAISE EXCEPTION 'Answer every check first (% not answered)', n; END IF;
    ELSIF card.phase = 'quotation' THEN
      RAISE EXCEPTION 'Confirm the customer''s approval and the firm promise on the Quotation tab';
    END IF;
    IF p_phase = 'in_service' THEN
      n := vs_job_card_not_ready(p_job_card);
      IF n > 0 THEN
        RAISE EXCEPTION 'Not ready to start: % problem(s) still wait for spares, outsourced work or the customer''s decision', n;
      END IF;
    END IF;
  ELSE
    RAISE EXCEPTION 'Move one phase at a time';
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET phase = p_phase WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
