-- KAN-125: general checklist items with an action (e.g. "Battery charge level" -> "Charge the battery").
-- A plain check is answered OK / Not OK / N/A as before. A check with an action can also be answered
-- "action started" (action_pending, e.g. charging takes hours) or "action done". Actions are standard work:
-- no quotation, no problem type, no charge. A running action holds the final quality check and Completed.
-- Not OK on an action item ("couldn't do it") can still be raised as a problem.

ALTER TABLE "vs_checklist_items"
  ADD COLUMN "action_label" text NULL,
  ADD CONSTRAINT "vs_checklist_items_action_label_check" CHECK ((action_label IS NULL) OR ((problem_type_id IS NULL) AND (btrim(action_label) <> ''::text)));
COMMENT ON COLUMN "vs_checklist_items"."action_label" IS 'General checklist only: what to do when the check is not right (e.g. Charge the battery); null = a plain check (KAN-125).';

ALTER TABLE "vs_job_card_checks"
  ADD COLUMN "action_label" text NULL,
  DROP CONSTRAINT "vs_job_card_checks_result_check",
  ADD CONSTRAINT "vs_job_card_checks_result_check" CHECK (result = ANY (ARRAY['ok'::text, 'not_ok'::text, 'na'::text, 'action_pending'::text, 'action_done'::text])),
  ADD CONSTRAINT "vs_job_card_checks_action_result_check" CHECK ((result IS NULL) OR (result <> ALL (ARRAY['action_pending'::text, 'action_done'::text])) OR (action_label IS NOT NULL));
COMMENT ON COLUMN "vs_job_card_checks"."action_label" IS 'Copied from the checklist item: what to do when the check is not right; allows the results action_pending and action_done (KAN-125).';

-- New job cards copy the action with the check.
CREATE OR REPLACE FUNCTION "vs_job_cards_add_general_checks" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO vs_job_card_checks (job_card_id, checklist_item_id, label, sort_order, action_label)
  SELECT NEW.id, i.id, i.label, i.sort_order, i.action_label
  FROM vs_checklist_items i
  WHERE i.problem_type_id IS NULL AND i.service_type_id = NEW.service_type_id AND i.active
    AND (i.unit_kind IS NULL OR i.unit_kind = (SELECT u.kind FROM vs_units u WHERE u.id = NEW.unit_id));
  RETURN NEW;
END;
$$;

-- My work: the inspecting technician answers action checks too.
CREATE OR REPLACE FUNCTION "vs_answer_my_check" ("p_check" uuid, "p_result" text, "p_notes" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  card vs_job_cards%ROWTYPE;
  chk vs_job_card_checks%ROWTYPE;
BEGIN
  IF NOT (vehicle_service_can('record_own_work') OR vehicle_service_can('manage_job_cards')) THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  SELECT * INTO chk FROM vs_job_card_checks WHERE id = p_check FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check not found'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = chk.job_card_id;
  IF me IS NULL OR card.inspection_technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This inspection is not assigned to you'; END IF;
  IF card.status <> 'open' OR card.phase <> 'inspection' THEN RAISE EXCEPTION 'The job card is no longer in Inspection'; END IF;
  IF card.inspection_done_at IS NOT NULL THEN RAISE EXCEPTION 'The inspection is already finished'; END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_job_card_stage_logs l WHERE l.job_card_id = card.id AND l.problem_id IS NULL AND l.technician_id = me
                  AND l.ended_at IS NULL AND l.stage_id = vs_inspection_stage_of(card.id)) THEN
    RAISE EXCEPTION 'Start the inspection first';
  END IF;
  IF chk.action_label IS NULL THEN
    IF p_result IS NOT NULL AND p_result NOT IN ('ok', 'not_ok', 'na') THEN RAISE EXCEPTION 'Choose OK, Not OK or Not applicable'; END IF;
    IF p_result = 'not_ok' AND NULLIF(btrim(p_notes), '') IS NULL THEN RAISE EXCEPTION 'Type what is wrong'; END IF;
  ELSE
    -- KAN-125: a check with an action (e.g. charge the battery).
    IF p_result IS NOT NULL AND p_result NOT IN ('ok', 'action_pending', 'action_done', 'not_ok', 'na') THEN
      RAISE EXCEPTION 'Choose OK, Action started, Action done, Couldn''t do it or Not applicable';
    END IF;
    IF p_result = 'not_ok' AND NULLIF(btrim(p_notes), '') IS NULL THEN RAISE EXCEPTION 'Type why the action could not be done'; END IF;
  END IF;
  UPDATE vs_job_card_checks SET result = p_result, notes = NULLIF(btrim(p_notes), '') WHERE id = p_check;
END;
$$;
COMMENT ON FUNCTION "vs_answer_my_check" IS 'A technician records a check of the inspection assigned to them, while it runs (KAN-110).';

-- My work: finish an action that was started (also after the inspection is finished).
CREATE OR REPLACE FUNCTION "vs_finish_my_action" ("p_check" uuid, "p_done" boolean, "p_notes" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  card vs_job_cards%ROWTYPE;
  chk vs_job_card_checks%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('record_own_work') THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  SELECT * INTO chk FROM vs_job_card_checks WHERE id = p_check FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check not found'; END IF;
  IF chk.result IS DISTINCT FROM 'action_pending' THEN RAISE EXCEPTION 'This action is not in progress'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = chk.job_card_id;
  IF me IS NULL OR (chk.technician_id IS DISTINCT FROM me AND card.inspection_technician_id IS DISTINCT FROM me) THEN
    RAISE EXCEPTION 'This action was started by someone else; ask your service advisor';
  END IF;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The job card is no longer open'; END IF;
  IF p_done IS NULL THEN RAISE EXCEPTION 'Say whether the action is done'; END IF;
  IF NOT p_done AND NULLIF(btrim(p_notes), '') IS NULL THEN RAISE EXCEPTION 'Type why the action could not be done'; END IF;
  UPDATE vs_job_card_checks
     SET result = CASE WHEN p_done THEN 'action_done' ELSE 'not_ok' END,
         notes = COALESCE(NULLIF(btrim(p_notes), ''), notes)
   WHERE id = p_check;
END;
$$;
COMMENT ON FUNCTION "vs_finish_my_action" IS 'A technician finishes a check action they started (e.g. charging), also after the inspection: done, or could not be done with a reason (KAN-125).';
REVOKE ALL ON FUNCTION vs_finish_my_action(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_finish_my_action(uuid, boolean, text) TO authenticated, service_role;

-- A running action holds the final quality check and Completed.
CREATE OR REPLACE FUNCTION "vs_record_quality_check" ("p_job_card" uuid, "p_checker" uuid, "p_items" jsonb, "p_note" text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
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

CREATE OR REPLACE FUNCTION "vs_complete_job_card" ("p_job_card" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  current_status TEXT;
  qc vs_job_card_quality_checks%ROWTYPE;
  n INTEGER;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to complete job cards';
  END IF;
  SELECT status INTO current_status FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF current_status <> 'open' THEN RAISE EXCEPTION 'Only an open job card can be completed (it is %)', current_status; END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_job_card_problems WHERE job_card_id = p_job_card) THEN
    RAISE EXCEPTION 'Add at least one problem before completing the job card';
  END IF;
  IF EXISTS (SELECT 1 FROM vs_job_card_stage_logs WHERE job_card_id = p_job_card AND ended_at IS NULL) THEN
    RAISE EXCEPTION 'Stop the running stage before completing the job card';
  END IF;
  -- KAN-125: a check action still running (e.g. the battery is charging) holds completion.
  SELECT count(*) INTO n FROM vs_job_card_checks c WHERE c.job_card_id = p_job_card AND c.result = 'action_pending';
  IF n > 0 THEN RAISE EXCEPTION 'Finish the check actions first: % still in progress', n; END IF;
  -- KAN-101: a passed final quality check, covering every approved problem, with no work after it.
  SELECT * INTO qc FROM vs_job_card_quality_checks WHERE job_card_id = p_job_card ORDER BY checked_at DESC, id DESC LIMIT 1;
  IF qc.id IS NULL THEN RAISE EXCEPTION 'Record a passed quality check first'; END IF;
  IF NOT qc.passed THEN RAISE EXCEPTION 'The last quality check failed; fix the problems and check again'; END IF;
  SELECT count(*) INTO n FROM vs_job_card_problems p
   WHERE p.job_card_id = p_job_card AND p.approval = 'approved'
     AND NOT EXISTS (SELECT 1 FROM vs_job_card_quality_check_items i WHERE i.check_id = qc.id AND i.problem_id = p.id);
  IF n > 0 THEN RAISE EXCEPTION 'The last quality check does not cover % approved problem(s); check again', n; END IF;
  IF EXISTS (SELECT 1 FROM vs_job_card_stage_logs WHERE job_card_id = p_job_card AND started_at > qc.checked_at) THEN
    RAISE EXCEPTION 'Work was logged after the last quality check; check again';
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET status = 'completed', completed_at = timezone('utc', now()), completed_by = auth.uid()
    WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
