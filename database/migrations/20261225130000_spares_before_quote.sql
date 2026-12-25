-- KAN-241: spares are checked before the quotation, so the customer agrees once, knowing the real date.
-- * spares_state gets 'not_available' (told to the customer in the quotation; never planned or started).
-- * The quotation is issued only when every problem's spares are checked; its snapshot keeps the availability.
-- * A problem is scheduled only with hours (estimated_hours) and never while its spares are not available.

ALTER TABLE "vs_job_card_problems" DROP CONSTRAINT "vs_job_card_problems_spares_state_check",
  ADD CONSTRAINT "vs_job_card_problems_spares_state_check" CHECK (spares_state = ANY (ARRAY['not_checked'::text, 'in_hand'::text, 'to_order'::text, 'ordered'::text, 'not_available'::text]));
COMMENT ON COLUMN "vs_job_card_problems"."spares_state" IS 'Readiness of spares, by hand (KAN-92): not_checked, in_hand (or none needed), to_order (spares_eta = expected date, optional), ordered (with spares_eta), not_available (KAN-241: told to the customer in the quotation; the problem is not planned or started).';

-- modify "vs_issue_quotation" function
CREATE OR REPLACE FUNCTION "vs_issue_quotation" ("p_job_card" uuid, "p_expected_delivery_at" timestamptz, "p_notes" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  v INTEGER;
  qid UUID;
  probs JSONB;
  lns JSONB;
  sub NUMERIC(14,2);
  gst NUMERIC(14,2);
  waiting INTEGER;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to issue quotations';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status <> 'open' OR card.phase <> 'quotation' THEN
    RAISE EXCEPTION 'A quotation can be issued only while the job card is open and in the quotation phase';
  END IF;
  IF p_expected_delivery_at IS NULL THEN RAISE EXCEPTION 'Enter the expected delivery date and time for the quotation'; END IF;
  -- KAN-113: every problem has a type (covers problems added after inspection and types without inspection).
  SELECT count(*) INTO waiting FROM vs_job_card_problems WHERE job_card_id = card.id AND problem_type_id IS NULL;
  IF waiting > 0 THEN
    RAISE EXCEPTION 'Give every problem a problem type first (% without a type)', waiting;
  END IF;
  SELECT count(*) INTO waiting FROM vs_job_card_problems WHERE job_card_id = card.id AND needs_analysis AND analysis_done_at IS NULL;
  IF waiting > 0 THEN
    RAISE EXCEPTION 'Finish the analysis of every problem that needs one first (% waiting)', waiting;
  END IF;
  -- KAN-241: know the parts before the promise; the quotation tells the customer when they arrive.
  SELECT count(*) INTO waiting FROM vs_job_card_problems WHERE job_card_id = card.id AND spares_state = 'not_checked';
  IF waiting > 0 THEN
    RAISE EXCEPTION 'Check the spares of every problem first (% not checked)', waiting;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_job_card_quote_lines WHERE job_card_id = card.id) THEN
    RAISE EXCEPTION 'Add at least one quotation line first';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id, 'description', p.description,
           'spares_state', p.spares_state, 'spares_eta', p.spares_eta, 'outsourced', p.outsourced) ORDER BY p.sort_order, p.created_at), '[]'::jsonb)
    INTO probs FROM vs_job_card_problems p WHERE p.job_card_id = card.id;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'problem_id', l.problem_id, 'kind', l.kind, 'description', l.description, 'part_no', l.part_no,
           'quantity', l.quantity, 'unit_price', l.unit_price, 'gst_pct', l.gst_pct, 'amount', l.amount,
           'gst_amount', round(l.amount * l.gst_pct / 100, 2))
           ORDER BY p.sort_order, p.created_at, l.kind DESC, l.sort_order, l.created_at), '[]'::jsonb),
         COALESCE(sum(l.amount), 0), COALESCE(sum(round(l.amount * l.gst_pct / 100, 2)), 0)
    INTO lns, sub, gst
    FROM vs_job_card_quote_lines l JOIN vs_job_card_problems p ON p.id = l.problem_id
   WHERE l.job_card_id = card.id;

  SELECT COALESCE(max(version), 0) + 1 INTO v FROM vs_job_card_quotations WHERE job_card_id = card.id;
  INSERT INTO vs_job_card_quotations (job_card_id, version, quote_no, expected_delivery_at, notes, problems, lines, subtotal, gst_total, total, issued_by)
  VALUES (card.id, v, 'QT-' || card.job_card_no || CASE WHEN v > 1 THEN '/' || v ELSE '' END, p_expected_delivery_at,
          NULLIF(btrim(p_notes), ''), probs, lns, sub, gst, sub + gst, auth.uid())
  RETURNING id INTO qid;

  -- A new version needs the customer's decisions again.
  PERFORM set_config('vehicle_service.approval', 'on', TRUE);
  UPDATE vs_job_card_problems SET approval = 'pending', approval_via = NULL, approval_note = NULL, approval_at = NULL, approval_by = NULL, approval_quotation_id = NULL
   WHERE job_card_id = card.id;
  PERFORM set_config('vehicle_service.approval', 'off', TRUE);
  RETURN qid;
END;
$$;

-- modify "vs_schedule_problem" function
CREATE OR REPLACE FUNCTION "vs_schedule_problem" ("p_problem" uuid, "p_technician" uuid, "p_start" timestamptz, "p_end" timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  prob vs_job_card_problems%ROWTYPE;
  card vs_job_cards%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to schedule work';
  END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Problem not found'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = prob.job_card_id;
  IF card.status <> 'open' OR card.phase NOT IN ('planning', 'scheduled', 'in_service') THEN
    RAISE EXCEPTION 'Work is scheduled after the customer''s approval, while the job card is open';
  END IF;
  IF prob.approval <> 'approved' OR prob.status <> 'open' THEN RAISE EXCEPTION 'Only approved, open problems are scheduled'; END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_technicians WHERE id = p_technician AND active) THEN
    RAISE EXCEPTION 'Pick an active technician';
  END IF;
  -- KAN-241: hours are required; the slot length, the deviations and the delivery date follow from them.
  IF prob.estimated_hours IS NULL THEN RAISE EXCEPTION 'Enter the hours for this problem first'; END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN RAISE EXCEPTION 'Enter the planned start (the end follows from the estimate)'; END IF;
  IF prob.spares_state = 'not_available' THEN
    RAISE EXCEPTION 'The spares are not available; quote a substitute or record the customer''s decline';
  END IF;
  IF prob.spares_state IN ('not_checked', 'to_order') THEN
    RAISE EXCEPTION 'Check or order the spares first; work is scheduled once they are in hand or have an expected date';
  END IF;
  IF prob.spares_state = 'ordered' AND p_start < prob.spares_eta THEN
    RAISE EXCEPTION 'The spares are expected %; plan the work after that', to_char(prob.spares_eta AT TIME ZONE 'Asia/Kolkata', 'DD Mon HH24:MI');
  END IF;
  IF prob.outsourced AND prob.outsource_returned_at IS NULL THEN
    IF prob.outsource_sent_at IS NULL THEN RAISE EXCEPTION 'Send the work to the vendor first; it is scheduled once it has a due date'; END IF;
    IF p_start < prob.outsource_due_at THEN
      RAISE EXCEPTION 'The vendor is due back %; plan the work after that', to_char(prob.outsource_due_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon HH24:MI');
    END IF;
  END IF;
  PERFORM set_config('vehicle_service.schedule', 'on', TRUE);
  UPDATE vs_job_card_problems SET technician_id = p_technician, planned_start_at = p_start, planned_end_at = p_end WHERE id = prob.id;
  PERFORM set_config('vehicle_service.schedule', 'off', TRUE);
  PERFORM vs_job_card_follow_schedule(card.id);
END;
$$;
