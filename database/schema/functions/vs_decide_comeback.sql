-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_kaizen_links.sql
-- atlas:import ../tables/vs_kaizens.sql

-- create "vs_decide_comeback" function
CREATE FUNCTION "vs_decide_comeback" ("p_problem" uuid, "p_confirm" boolean, "p_note" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  prob vs_job_card_problems%ROWTYPE;
  earlier vs_job_card_problems%ROWTYPE;
  card vs_job_cards%ROWTYPE;
  earlier_no text;
  kaizen_id uuid;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to decide comebacks';
  END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Problem not found'; END IF;
  IF prob.comeback_state IS DISTINCT FROM 'suggested' THEN RAISE EXCEPTION 'This problem is not awaiting a comeback decision'; END IF;
  IF p_confirm IS NULL THEN RAISE EXCEPTION 'Confirm or dismiss'; END IF;
  IF NOT p_confirm AND NULLIF(btrim(p_note), '') IS NULL THEN
    RAISE EXCEPTION 'Say why it is not a comeback';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = prob.job_card_id;
  SELECT * INTO earlier FROM vs_job_card_problems WHERE id = prob.comeback_of_problem_id;
  SELECT job_card_no INTO earlier_no FROM vs_job_cards WHERE id = earlier.job_card_id;

  PERFORM set_config('vehicle_service.comeback', 'on', TRUE);
  UPDATE vs_job_card_problems
     SET comeback_state = CASE WHEN p_confirm THEN 'confirmed' ELSE 'dismissed' END,
         comeback_note = NULLIF(btrim(p_note), ''), comeback_decided_at = timezone('utc', now()), comeback_decided_by = auth.uid()
   WHERE id = prob.id;
  PERFORM set_config('vehicle_service.comeback', 'off', TRUE);

  IF p_confirm THEN
    INSERT INTO vs_kaizens (title, problem_statement, service_type_id)
    VALUES ('Comeback: ' || prob.description || ' (' || card.job_card_no || ' after ' || COALESCE(earlier_no, 'an earlier job card') || ')',
            'Came back with the same problem type after delivery. Earlier: ' || COALESCE(earlier.description, '—')
              || '. Now: ' || prob.description || COALESCE('. ' || NULLIF(btrim(p_note), ''), '') || '.',
            card.service_type_id)
    RETURNING id INTO kaizen_id;
    INSERT INTO vs_kaizen_links (kaizen_id, problem_id) VALUES (kaizen_id, prob.id);
    IF earlier.id IS NOT NULL THEN INSERT INTO vs_kaizen_links (kaizen_id, problem_id) VALUES (kaizen_id, earlier.id); END IF;
  END IF;
  RETURN kaizen_id;
END;
$$;
