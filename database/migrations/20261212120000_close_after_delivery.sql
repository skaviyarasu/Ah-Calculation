-- KAN-113: decisions from the service documentation review (SDD-SVC-01 section 13).
-- 1. A job card is closed only after delivery; an administrator may close without one, with a reason.
--    The delivery is fixed once the job card is closed (reopen to change it).
-- 2. Every problem has a problem type before leaving inspection and before a quotation is issued or confirmed;
--    every service type gets an "Other" problem type so nobody is stuck.
-- 3. Phase limits are shop working hours (comment only; the code already measures working hours).
-- Hand-written: Docker unavailable (C: full), not yet tested on a scratch database.

ALTER TABLE "vs_job_cards" ADD COLUMN "closed_without_delivery_reason" text NULL;
COMMENT ON COLUMN "vs_job_cards"."closed_without_delivery_reason" IS 'Why an administrator closed the job card without a delivery (customer never collected, unit scrapped; KAN-113).';
COMMENT ON TABLE "vs_phase_limits" IS 'Longest a job card should stay in a phase, per service type, in shop working hours (vs_working_minutes). A phase with no row has no limit.';

-- Close: delivery first, or an administrator's reason.
DROP FUNCTION "vs_close_job_card"(uuid);
CREATE FUNCTION "vs_close_job_card" ("p_job_card" uuid, "p_reason" text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  current_status TEXT;
  delivered TIMESTAMPTZ;
  why TEXT := NULLIF(btrim(p_reason), '');
  unexplained INTEGER;
BEGIN
  IF NOT vehicle_service_can('record_job_charges') THEN
    RAISE EXCEPTION 'You are not allowed to close job cards';
  END IF;
  SELECT status, delivered_at INTO current_status, delivered FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF current_status <> 'completed' THEN RAISE EXCEPTION 'Only a completed job card can be closed (it is %)', current_status; END IF;
  -- KAN-113: closed only after delivery; an administrator may close without one, with a reason.
  IF delivered IS NULL THEN
    IF NOT is_current_user_admin() THEN
      RAISE EXCEPTION 'Record the delivery before closing the job card';
    END IF;
    IF why IS NULL THEN
      RAISE EXCEPTION 'Give the reason for closing without a delivery';
    END IF;
  ELSE
    why := NULL;
  END IF;
  PERFORM vs_refresh_job_card_deviations(p_job_card);
  SELECT count(*) INTO unexplained FROM vs_job_card_deviations WHERE job_card_id = p_job_card AND reason_id IS NULL;
  IF unexplained > 0 THEN
    RAISE EXCEPTION 'Give a reason for every deviation before closing (% without a reason)', unexplained;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET status = 'closed', closed_at = timezone('utc', now()), closed_by = auth.uid(),
         closed_without_delivery_reason = why
    WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;

-- Delivery: not on a closed job card.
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
  -- KAN-113: the delivery is fixed once the job card is closed.
  IF card.status = 'closed' THEN
    RAISE EXCEPTION 'The job card is closed; an administrator must reopen it to change the delivery';
  END IF;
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

-- Reopen clears the reason.
CREATE OR REPLACE FUNCTION "vs_reopen_job_card" ("p_job_card" uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  current_status TEXT;
  new_status TEXT;
BEGIN
  IF NOT is_current_user_admin() THEN
    RAISE EXCEPTION 'Only an administrator can reopen a job card';
  END IF;
  SELECT status INTO current_status FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF current_status IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  new_status := CASE current_status WHEN 'closed' THEN 'completed' WHEN 'completed' THEN 'open' END;
  IF new_status IS NULL THEN RAISE EXCEPTION 'The job card is already open'; END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  IF new_status = 'completed' THEN
    UPDATE vs_job_cards SET status = 'completed', closed_at = NULL, closed_by = NULL, closed_without_delivery_reason = NULL WHERE id = p_job_card;
  ELSE
    UPDATE vs_job_cards SET status = 'open', completed_at = NULL, completed_by = NULL WHERE id = p_job_card;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
  RETURN new_status;
END;
$$;

-- The reason changes only through close / reopen.
CREATE OR REPLACE FUNCTION "vs_job_cards_before_update" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  st vs_service_types%ROWTYPE;
BEGIN
  IF NEW.service_type_id IS DISTINCT FROM OLD.service_type_id THEN
    RAISE EXCEPTION 'The service type of a job card cannot be changed';
  END IF;
  IF current_setting('vehicle_service.status_change', TRUE) IS DISTINCT FROM 'on' THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.completed_at IS DISTINCT FROM OLD.completed_at OR NEW.completed_by IS DISTINCT FROM OLD.completed_by
       OR NEW.closed_at IS DISTINCT FROM OLD.closed_at OR NEW.closed_by IS DISTINCT FROM OLD.closed_by
       OR NEW.closed_without_delivery_reason IS DISTINCT FROM OLD.closed_without_delivery_reason
       OR NEW.job_card_no IS DISTINCT FROM OLD.job_card_no OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Use complete / close / reopen to change the status of a job card';
    END IF;
    IF NEW.inspection_done_at IS DISTINCT FROM OLD.inspection_done_at THEN
      RAISE EXCEPTION 'The inspection is finished by its technician on My work';
    END IF;
    IF NEW.phase IS DISTINCT FROM OLD.phase THEN
      RAISE EXCEPTION 'Use the phase buttons to move a job card to another phase';
    END IF;
    IF NEW.revised_delivery_at IS DISTINCT FROM OLD.revised_delivery_at THEN
      RAISE EXCEPTION 'Use "Revise delivery date" to change the revised delivery date';
    END IF;
    IF NEW.firm_delivery_at IS DISTINCT FROM OLD.firm_delivery_at OR NEW.firm_set_at IS DISTINCT FROM OLD.firm_set_at
       OR NEW.firm_set_by IS DISTINCT FROM OLD.firm_set_by THEN
      RAISE EXCEPTION 'The firm promise is set by confirming the quotation; use "Revise delivery date" to change it';
    END IF;
    IF NEW.delivered_at IS DISTINCT FROM OLD.delivered_at OR NEW.delivered_by IS DISTINCT FROM OLD.delivered_by THEN
      RAISE EXCEPTION 'Use "Record delivery" to set when the vehicle was delivered';
    END IF;
    IF NEW.expected_delivery_at IS DISTINCT FROM OLD.expected_delivery_at
       AND (EXISTS (SELECT 1 FROM vs_job_card_delivery_revisions r WHERE r.job_card_id = OLD.id) OR OLD.firm_delivery_at IS NOT NULL) THEN
      RAISE EXCEPTION 'The delivery promise has been revised or made firm; use "Revise delivery date" instead';
    END IF;
  END IF;
  SELECT * INTO st FROM vs_service_types WHERE id = NEW.service_type_id;
  IF st.needs_vehicle AND NEW.vehicle_id IS NULL AND OLD.vehicle_id IS NOT NULL THEN
    RAISE EXCEPTION 'This service type needs a vehicle on the job card';
  END IF;
  IF st.needs_serial AND NEW.unit_id IS NULL AND OLD.unit_id IS NOT NULL THEN
    RAISE EXCEPTION 'This service type needs a unit on the job card';
  END IF;
  -- Reopened: back to a phase the service type still uses.
  IF NEW.status = 'open' AND OLD.status <> 'open' THEN
    NEW.phase := vs_fit_phase(st.phases, NEW.phase);
  END IF;
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

-- Every problem has a type: leaving inspection, issuing and confirming a quotation.
CREATE OR REPLACE FUNCTION "vs_set_job_card_phase" ("p_job_card" uuid, "p_phase" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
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
    IF NOT is_current_user_admin() THEN
      RAISE EXCEPTION 'Only an administrator can move a job card back a phase';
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
  IF NOT EXISTS (SELECT 1 FROM vs_job_card_quote_lines WHERE job_card_id = card.id) THEN
    RAISE EXCEPTION 'Add at least one quotation line first';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id, 'description', p.description) ORDER BY p.sort_order, p.created_at), '[]'::jsonb)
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

CREATE OR REPLACE FUNCTION "vs_confirm_quotation" ("p_job_card" uuid, "p_firm_delivery_at" timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  quote vs_job_card_quotations%ROWTYPE;
  phases TEXT[];
  nxt TEXT;
  n INTEGER;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to confirm quotations';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status <> 'open' OR card.phase <> 'quotation' THEN
    RAISE EXCEPTION 'The job card must be open and in the quotation phase';
  END IF;
  IF p_firm_delivery_at IS NULL THEN RAISE EXCEPTION 'Enter the firm delivery date and time agreed with the customer'; END IF;
  SELECT * INTO quote FROM vs_job_card_quotations WHERE job_card_id = card.id ORDER BY version DESC LIMIT 1;
  IF quote.id IS NULL THEN RAISE EXCEPTION 'Issue a quotation first'; END IF;
  SELECT count(*) INTO n FROM vs_job_card_problems p
   WHERE p.job_card_id = card.id AND NOT quote.problems @> jsonb_build_array(jsonb_build_object('id', p.id));
  IF n > 0 THEN RAISE EXCEPTION 'Some problems are not on the latest quotation; issue a new version first'; END IF;
  -- KAN-113: every problem has a type.
  SELECT count(*) INTO n FROM vs_job_card_problems WHERE job_card_id = card.id AND problem_type_id IS NULL;
  IF n > 0 THEN RAISE EXCEPTION 'Give every problem a problem type first (% without a type)', n; END IF;
  SELECT count(*) INTO n FROM vs_job_card_problems WHERE job_card_id = card.id AND approval = 'pending';
  IF n > 0 THEN RAISE EXCEPTION 'Record the customer''s decision on every problem first (% pending)', n; END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_job_card_problems WHERE job_card_id = card.id AND approval = 'approved') THEN
    RAISE EXCEPTION 'The customer approved no problem; nothing to plan';
  END IF;

  SELECT t.phases INTO phases FROM vs_service_types t WHERE t.id = card.service_type_id;
  nxt := phases[array_position(phases, 'quotation') + 1];
  IF nxt = 'in_service' THEN
    n := vs_job_card_not_ready(card.id);
    IF n > 0 THEN
      RAISE EXCEPTION 'Not ready to start: % problem(s) still wait for spares or outsourced work; mark them ready first', n;
    END IF;
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards
     SET firm_delivery_at = p_firm_delivery_at, firm_set_at = timezone('utc', now()), firm_set_by = auth.uid(),
         revised_delivery_at = NULL, phase = COALESCE(nxt, phase)
   WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;

-- An "Other" problem type on every service type, now and for new ones.
CREATE FUNCTION "vs_service_types_add_other" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  -- KAN-113: every problem needs a type, so every service type has an "Other" type for problems that fit no other.
  INSERT INTO vs_problem_types (service_type_id, name, description)
  SELECT NEW.id, 'Other', 'A problem that fits no other type; describe it in the problem.'
  WHERE NOT EXISTS (SELECT 1 FROM vs_problem_types WHERE service_type_id = NEW.id AND lower(name) = 'other');
  RETURN NULL;
END;
$$;
CREATE TRIGGER "vs_service_types_add_other" AFTER INSERT ON "vs_service_types" FOR EACH ROW EXECUTE FUNCTION "vs_service_types_add_other"();
INSERT INTO vs_problem_types (service_type_id, name, description)
SELECT t.id, 'Other', 'A problem that fits no other type; describe it in the problem.'
  FROM vs_service_types t
 WHERE NOT EXISTS (SELECT 1 FROM vs_problem_types p WHERE p.service_type_id = t.id AND lower(p.name) = 'other');
-- An existing inactive "Other" is made active again.
UPDATE vs_problem_types SET active = true WHERE lower(name) = 'other' AND NOT active;

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION vs_close_job_card(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_close_job_card(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_service_types_add_other() FROM PUBLIC, anon, authenticated;
