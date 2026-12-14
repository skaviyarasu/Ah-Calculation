-- atlas:import vehicle_service_can.sql
-- atlas:import ../tables/vs_job_card_checks.sql
-- atlas:import ../tables/vs_job_card_problems.sql
-- atlas:import ../tables/vs_job_card_quality_check_items.sql
-- atlas:import ../tables/vs_job_card_quality_checks.sql
-- atlas:import ../tables/vs_job_card_stage_logs.sql
-- atlas:import ../tables/vs_job_cards.sql
-- atlas:import ../tables/vs_technicians.sql

-- create "vs_record_quality_check" function
CREATE FUNCTION "vs_record_quality_check" ("p_job_card" uuid, "p_checker" uuid, "p_items" jsonb, "p_note" text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  prob vs_job_card_problems%ROWTYPE;
  item jsonb;
  check_id uuid;
  item_ok boolean;
  all_ok boolean := true;
  n integer;
  result text;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to record quality checks';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status <> 'open' OR card.phase <> 'in_service' THEN
    RAISE EXCEPTION 'The quality check is done while the job card is open and in service';
  END IF;
  IF EXISTS (SELECT 1 FROM vs_job_card_stage_logs WHERE job_card_id = card.id AND ended_at IS NULL) THEN
    RAISE EXCEPTION 'Stop the running stage before the quality check';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_technicians WHERE id = p_checker AND active) THEN
    RAISE EXCEPTION 'Pick the checker from the active technicians';
  END IF;
  -- KAN-125: a check action still running (e.g. the battery is charging) holds the quality check.
  SELECT count(*) INTO n FROM vs_job_card_checks c WHERE c.job_card_id = card.id AND c.result = 'action_pending';
  IF n > 0 THEN RAISE EXCEPTION 'Finish the check actions first: % still in progress', n; END IF;
  SELECT count(*) INTO n FROM vs_job_card_problems WHERE job_card_id = card.id AND approval = 'approved' AND status = 'open';
  IF n > 0 THEN RAISE EXCEPTION 'Finish the work first: % approved problem(s) still open', n; END IF;
  IF jsonb_typeof(p_items) <> 'array' THEN RAISE EXCEPTION 'Give a result for every approved problem'; END IF;
  SELECT count(*) INTO n FROM vs_job_card_problems p
   WHERE p.job_card_id = card.id AND p.approval = 'approved'
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_items) e WHERE e->>'problem_id' = p.id::text);
  IF n > 0 THEN RAISE EXCEPTION 'Give a result for every approved problem (% missing)', n; END IF;

  INSERT INTO vs_job_card_quality_checks (job_card_id, checker_id, passed, note)
  VALUES (card.id, p_checker, false, NULLIF(btrim(p_note), '')) RETURNING id INTO check_id;

  FOR item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO prob FROM vs_job_card_problems
     WHERE id = (item->>'problem_id')::uuid AND job_card_id = card.id AND approval = 'approved';
    IF NOT FOUND THEN RAISE EXCEPTION 'A result is for a problem that is not an approved problem of this job card'; END IF;
    IF prob.technician_id = p_checker OR EXISTS (
         SELECT 1 FROM vs_job_card_stage_logs WHERE problem_id = prob.id AND technician_id = p_checker) THEN
      RAISE EXCEPTION 'The checker worked on "%"; someone else must check it', prob.description;
    END IF;
    result := COALESCE(item->>'test_result', 'not_tested');
    IF item->'fixed' IS NULL OR jsonb_typeof(item->'fixed') <> 'boolean' THEN
      RAISE EXCEPTION 'Say whether "%" is fixed', prob.description;
    END IF;
    item_ok := NOT (prob.status = 'fixed' AND NOT (item->>'fixed')::boolean) AND result <> 'failed';
    IF NOT item_ok AND NULLIF(btrim(item->>'note'), '') IS NULL THEN
      RAISE EXCEPTION 'Note what is wrong with "%"', prob.description;
    END IF;
    INSERT INTO vs_job_card_quality_check_items (check_id, problem_id, fixed, test_result, note, passed)
    VALUES (check_id, prob.id, (item->>'fixed')::boolean, result, NULLIF(btrim(item->>'note'), ''), item_ok);
    IF NOT item_ok THEN
      all_ok := false;
      UPDATE vs_job_card_problems SET status = 'open' WHERE id = prob.id;
    END IF;
  END LOOP;

  UPDATE vs_job_card_quality_checks SET passed = all_ok WHERE id = check_id;
  RETURN all_ok;
END;
$$;
