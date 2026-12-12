-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_kaizen_links.sql
-- atlas:import ../tables/vs_kaizens.sql

-- create "vs_link_rework" function
CREATE FUNCTION "vs_link_rework" ("p_problem" uuid, "p_earlier" uuid, "p_note" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  prob vs_job_card_problems%ROWTYPE;
  earlier vs_job_card_problems%ROWTYPE;
  card vs_job_cards%ROWTYPE;
  ecard vs_job_cards%ROWTYPE;
  why text := NULLIF(btrim(p_note), '');
  kaizen_id uuid;
BEGIN
  -- KAN-115: the advisor links a rework the automatic comeback match missed; it is a confirmed comeback.
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to link reworks';
  END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Problem not found'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = prob.job_card_id;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'A rework is linked while the job card is open'; END IF;
  IF prob.comeback_state = 'confirmed' THEN RAISE EXCEPTION 'This problem is already linked as a comeback'; END IF;
  IF why IS NULL THEN RAISE EXCEPTION 'Say why this is a rework of that job'; END IF;
  SELECT * INTO earlier FROM vs_job_card_problems WHERE id = p_earlier;
  SELECT * INTO ecard FROM vs_job_cards WHERE id = earlier.job_card_id;
  IF earlier.id IS NULL OR ecard.id = card.id OR earlier.approval <> 'approved' OR ecard.status NOT IN ('completed', 'closed')
     OR NOT ((card.vehicle_id IS NOT NULL AND ecard.vehicle_id = card.vehicle_id) OR (card.unit_id IS NOT NULL AND ecard.unit_id = card.unit_id)) THEN
    RAISE EXCEPTION 'Pick an approved problem of an earlier completed job card of the same vehicle or unit';
  END IF;

  PERFORM set_config('vehicle_service.comeback', 'on', TRUE);
  UPDATE vs_job_card_problems
     SET comeback_of_problem_id = earlier.id, comeback_state = 'confirmed', comeback_note = why,
         comeback_decided_at = timezone('utc', now()), comeback_decided_by = auth.uid()
   WHERE id = prob.id;
  PERFORM set_config('vehicle_service.comeback', 'off', TRUE);

  INSERT INTO vs_kaizens (title, problem_statement, service_type_id)
  VALUES ('Comeback: ' || prob.description || ' (' || card.job_card_no || ' after ' || ecard.job_card_no || ')',
          'Rework linked by the service advisor. Earlier: ' || earlier.description || '. Now: ' || prob.description || '. ' || why || '.',
          card.service_type_id)
  RETURNING id INTO kaizen_id;
  INSERT INTO vs_kaizen_links (kaizen_id, problem_id) VALUES (kaizen_id, prob.id), (kaizen_id, earlier.id);
  RETURN kaizen_id;
END;
$$;
