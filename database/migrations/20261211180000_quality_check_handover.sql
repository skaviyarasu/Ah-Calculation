-- KAN-101 (TPS, jidoka): final quality check before completion, first-time-right, handover record.
--
-- 1. Quality check while In service: a named checker (from the technician list) confirms each
--    approved problem — fixed or not, a road/function test result and a note. The checker may not
--    be a technician who did the work on that problem (assigned, or logged time on it).
-- 2. The check passes when every problem recorded as fixed is confirmed fixed and no test failed.
--    A failed check reopens the failing problems for rework; the card stays In service.
-- 3. vs_complete_job_card needs the latest check to have passed, to cover every approved problem,
--    and no work logged after it.
-- 4. Handover record (work explained, old parts shown, advice given; a "no" needs a note) is
--    required before the delivery is recorded.

CREATE TABLE "vs_job_card_quality_checks" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "checker_id" uuid NOT NULL,
  "checked_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "passed" boolean NOT NULL,
  "note" text NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_quality_checks_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_quality_checks_checker_id_fkey" FOREIGN KEY ("checker_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_quality_checks_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL
);
CREATE INDEX "vs_job_card_quality_checks_card_idx" ON "vs_job_card_quality_checks" ("job_card_id", "checked_at");
CREATE INDEX "vs_job_card_quality_checks_checker_idx" ON "vs_job_card_quality_checks" ("checker_id");
CREATE INDEX "vs_job_card_quality_checks_created_by_idx" ON "vs_job_card_quality_checks" ("created_by");
COMMENT ON TABLE "vs_job_card_quality_checks" IS 'Final quality checks of a job card (KAN-101); written only by vs_record_quality_check. The first one decides first-time-right.';
ALTER TABLE "vs_job_card_quality_checks" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Quality checks readable" ON "vs_job_card_quality_checks" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

CREATE TABLE "vs_job_card_quality_check_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "check_id" uuid NOT NULL,
  "problem_id" uuid NOT NULL,
  "fixed" boolean NOT NULL,
  "test_result" text NOT NULL DEFAULT 'not_tested',
  "note" text NULL,
  "passed" boolean NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_quality_check_items_check_id_fkey" FOREIGN KEY ("check_id") REFERENCES "vs_job_card_quality_checks" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_quality_check_items_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_quality_check_items_test_result_check" CHECK (test_result = ANY (ARRAY['passed'::text, 'failed'::text, 'not_tested'::text]))
);
CREATE UNIQUE INDEX "vs_job_card_quality_check_items_problem_idx" ON "vs_job_card_quality_check_items" ("check_id", "problem_id");
CREATE INDEX "vs_job_card_quality_check_items_problem_id_idx" ON "vs_job_card_quality_check_items" ("problem_id");
COMMENT ON TABLE "vs_job_card_quality_check_items" IS 'Per approved problem: confirmed fixed, road/function test result, note; passed = not (recorded fixed but not confirmed) and test not failed.';
ALTER TABLE "vs_job_card_quality_check_items" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Quality check items readable" ON "vs_job_card_quality_check_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

-- p_items: [{"problem_id": uuid, "fixed": bool, "test_result": "passed|failed|not_tested", "note": text}]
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

-- ---------------------------------------------------------------------------------------------
-- Handover
-- ---------------------------------------------------------------------------------------------
CREATE TABLE "vs_job_card_handovers" (
  "job_card_id" uuid NOT NULL,
  "work_explained" boolean NOT NULL,
  "old_parts_shown" boolean NOT NULL,
  "advice_given" boolean NOT NULL,
  "note" text NULL,
  "recorded_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "recorded_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("job_card_id"),
  CONSTRAINT "vs_job_card_handovers_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_handovers_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_handovers_note_check" CHECK ((work_explained AND old_parts_shown AND advice_given) OR ((note IS NOT NULL) AND (btrim(note) <> ''::text)))
);
CREATE INDEX "vs_job_card_handovers_recorded_by_idx" ON "vs_job_card_handovers" ("recorded_by");
COMMENT ON TABLE "vs_job_card_handovers" IS 'Handover to the customer (KAN-101): work explained, old parts shown, advice given; a "no" needs a note. Required before the delivery is recorded.';
ALTER TABLE "vs_job_card_handovers" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Handovers readable" ON "vs_job_card_handovers" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

CREATE FUNCTION "vs_record_handover" ("p_job_card" uuid, "p_work_explained" boolean, "p_old_parts_shown" boolean, "p_advice_given" boolean, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to record handovers';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status <> 'completed' OR card.delivered_at IS NOT NULL THEN
    RAISE EXCEPTION 'The handover is recorded when a completed job card is delivered';
  END IF;
  IF p_work_explained IS NULL OR p_old_parts_shown IS NULL OR p_advice_given IS NULL THEN
    RAISE EXCEPTION 'Answer every handover question';
  END IF;
  IF NOT (p_work_explained AND p_old_parts_shown AND p_advice_given) AND NULLIF(btrim(p_note), '') IS NULL THEN
    RAISE EXCEPTION 'Note why, for each handover question answered no';
  END IF;
  INSERT INTO vs_job_card_handovers (job_card_id, work_explained, old_parts_shown, advice_given, note)
  VALUES (card.id, p_work_explained, p_old_parts_shown, p_advice_given, NULLIF(btrim(p_note), ''))
  ON CONFLICT (job_card_id) DO UPDATE
    SET work_explained = EXCLUDED.work_explained, old_parts_shown = EXCLUDED.old_parts_shown, advice_given = EXCLUDED.advice_given,
        note = EXCLUDED.note, recorded_at = EXCLUDED.recorded_at, recorded_by = auth.uid();
END;
$$;

CREATE OR REPLACE FUNCTION "vs_record_job_card_delivery" ("p_job_card" uuid, "p_delivered_at" timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to record deliveries';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status = 'open' THEN RAISE EXCEPTION 'Mark the job card completed before recording the delivery'; END IF;
  IF p_delivered_at IS NOT NULL AND p_delivered_at < card.received_at THEN
    RAISE EXCEPTION 'The delivery cannot be before the vehicle was received';
  END IF;
  IF p_delivered_at IS NOT NULL AND p_delivered_at > timezone('utc', now()) + INTERVAL '5 minutes' THEN
    RAISE EXCEPTION 'The delivery cannot be in the future';
  END IF;
  -- KAN-101: the handover is recorded first.
  IF p_delivered_at IS NOT NULL AND card.delivered_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM vs_job_card_handovers WHERE job_card_id = card.id) THEN
    RAISE EXCEPTION 'Record the handover (work explained, old parts shown, advice given) first';
  END IF;

  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards
     SET delivered_at = p_delivered_at,
         delivered_by = CASE WHEN p_delivered_at IS NULL THEN NULL ELSE auth.uid() END
   WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;

REVOKE ALL ON FUNCTION vs_record_quality_check(uuid, uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_record_quality_check(uuid, uuid, jsonb, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_record_handover(uuid, boolean, boolean, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_record_handover(uuid, boolean, boolean, boolean, text) TO authenticated, service_role;
