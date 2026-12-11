-- KAN-103 (TPS): triage and analysis before quoting, charges during the work, quote vs actual.
--
-- 1. Triage: a problem can need an analysis (time budget + technician) before it can be quoted.
--    Defaults come from the problem type; the advisor can change them until the analysis starts.
--    Analysis time (shop working minutes) over budget + tolerance is an 'analysis' deviation.
-- 2. Charges during the work: spares and labour can be recorded by the service advisor or Accounts
--    while the card is open past quotation (approved work only), and by Accounts after Completed.
--    Every charge line carries a GST %.
-- 3. Quote vs actual: actual charges (incl. GST) of a quoted, approved problem above its quoted total
--    + tolerance are a 'quote' deviation (amounts in planned_amount / actual_amount).

-- ---------------------------------------------------------------------------------------------
-- 1. Triage and analysis
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "vs_problem_types"
  ADD COLUMN "needs_analysis" boolean NOT NULL DEFAULT false,
  ADD COLUMN "analysis_hours" numeric(6,2) NULL,
  ADD CONSTRAINT "vs_problem_types_analysis_hours_check" CHECK ((analysis_hours IS NULL) OR (analysis_hours > (0)::numeric));
COMMENT ON COLUMN "vs_problem_types"."needs_analysis" IS 'Default for new problems of this type: needs an analysis before it can be quoted (KAN-103).';
COMMENT ON COLUMN "vs_problem_types"."analysis_hours" IS 'Default analysis time budget in hours (shop working time).';

ALTER TABLE "vs_job_card_problems"
  ADD COLUMN "needs_analysis" boolean NOT NULL DEFAULT false,
  ADD COLUMN "analysis_hours" numeric(6,2) NULL,
  ADD COLUMN "analysis_technician_id" uuid NULL,
  ADD COLUMN "analysis_started_at" timestamptz NULL,
  ADD COLUMN "analysis_done_at" timestamptz NULL,
  ADD COLUMN "findings" text NULL,
  ADD CONSTRAINT "vs_job_card_problems_analysis_technician_id_fkey" FOREIGN KEY ("analysis_technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  ADD CONSTRAINT "vs_job_card_problems_analysis_hours_check" CHECK ((analysis_hours IS NULL) OR (analysis_hours > (0)::numeric)),
  ADD CONSTRAINT "vs_job_card_problems_analysis_check" CHECK (
    ((analysis_started_at IS NULL) AND (analysis_done_at IS NULL) AND (findings IS NULL))
    OR ((analysis_started_at IS NOT NULL) AND needs_analysis AND ((analysis_done_at IS NULL) OR ((analysis_done_at >= analysis_started_at) AND (findings IS NOT NULL) AND (btrim(findings) <> ''::text))))
  );
CREATE INDEX "vs_job_card_problems_analysis_technician_idx" ON "vs_job_card_problems" ("analysis_technician_id");
COMMENT ON COLUMN "vs_job_card_problems"."needs_analysis" IS 'Needs an analysis before it can be quoted or approved (KAN-103); defaults from the problem type.';
COMMENT ON COLUMN "vs_job_card_problems"."analysis_started_at" IS 'Set only through vs_start_problem_analysis.';
COMMENT ON COLUMN "vs_job_card_problems"."analysis_done_at" IS 'Set only through vs_finish_problem_analysis, with the findings.';

-- Defaults from the problem type on insert, and when the type changes before the analysis starts.
CREATE FUNCTION "vs_job_card_problems_default_analysis" () RETURNS trigger LANGUAGE plpgsql SET "search_path" = public AS $$
BEGIN
  IF NEW.problem_type_id IS NOT NULL AND NEW.analysis_started_at IS NULL
     AND (TG_OP = 'INSERT' OR NEW.problem_type_id IS DISTINCT FROM OLD.problem_type_id) THEN
    SELECT t.needs_analysis, t.analysis_hours INTO NEW.needs_analysis, NEW.analysis_hours
      FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
    NEW.needs_analysis := COALESCE(NEW.needs_analysis, false);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION vs_job_card_problems_default_analysis() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER "vs_job_card_problems_default_analysis" BEFORE INSERT OR UPDATE OF problem_type_id ON "vs_job_card_problems"
  FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_default_analysis"();

-- The analysis record is written only by the functions below; triage can't change once it started.
CREATE FUNCTION "vs_job_card_problems_analysis_guard" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF current_setting('vehicle_service.analysis', TRUE) = 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.analysis_technician_id := NULL; NEW.analysis_started_at := NULL; NEW.analysis_done_at := NULL; NEW.findings := NULL;
    RETURN NEW;
  END IF;
  IF NEW.analysis_started_at IS DISTINCT FROM OLD.analysis_started_at OR NEW.analysis_done_at IS DISTINCT FROM OLD.analysis_done_at
     OR NEW.findings IS DISTINCT FROM OLD.findings OR NEW.analysis_technician_id IS DISTINCT FROM OLD.analysis_technician_id THEN
    RAISE EXCEPTION 'Use Start / Finish analysis on the problem';
  END IF;
  IF OLD.analysis_started_at IS NOT NULL AND (NEW.needs_analysis IS DISTINCT FROM OLD.needs_analysis OR NEW.analysis_hours IS DISTINCT FROM OLD.analysis_hours) THEN
    RAISE EXCEPTION 'The analysis has started; its need and time budget can no longer change';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION vs_job_card_problems_analysis_guard() FROM PUBLIC, anon, authenticated;
-- Fires before vs_job_card_problems_default_analysis (alphabetical); the defaults never touch the analysis record.
CREATE TRIGGER "vs_job_card_problems_analysis_guard" BEFORE INSERT OR UPDATE ON "vs_job_card_problems"
  FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_analysis_guard"();

CREATE FUNCTION "vs_start_problem_analysis" ("p_problem" uuid, "p_technician" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  prob vs_job_card_problems%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to start an analysis';
  END IF;
  SELECT jc.* INTO card FROM vs_job_cards jc JOIN vs_job_card_problems p ON p.job_card_id = jc.id WHERE p.id = p_problem FOR UPDATE OF jc;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Problem not found'; END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  IF NOT prob.needs_analysis THEN RAISE EXCEPTION 'This problem is not marked as needing analysis'; END IF;
  IF prob.approval = 'declined' THEN RAISE EXCEPTION 'The customer declined this problem'; END IF;
  IF prob.analysis_started_at IS NOT NULL THEN RAISE EXCEPTION 'The analysis has already started'; END IF;
  IF p_technician IS NULL THEN RAISE EXCEPTION 'Choose the technician doing the analysis'; END IF;

  PERFORM set_config('vehicle_service.analysis', 'on', TRUE);
  UPDATE vs_job_card_problems SET analysis_technician_id = p_technician, analysis_started_at = timezone('utc', now()) WHERE id = p_problem;
  PERFORM set_config('vehicle_service.analysis', 'off', TRUE);
END;
$$;

CREATE FUNCTION "vs_finish_problem_analysis" ("p_problem" uuid, "p_findings" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  prob vs_job_card_problems%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to finish an analysis';
  END IF;
  SELECT jc.* INTO card FROM vs_job_cards jc JOIN vs_job_card_problems p ON p.job_card_id = jc.id WHERE p.id = p_problem FOR UPDATE OF jc;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Problem not found'; END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  IF prob.analysis_started_at IS NULL THEN RAISE EXCEPTION 'Start the analysis first'; END IF;
  IF prob.analysis_done_at IS NOT NULL THEN RAISE EXCEPTION 'The analysis is already finished'; END IF;
  IF p_findings IS NULL OR btrim(p_findings) = '' THEN RAISE EXCEPTION 'Record the findings of the analysis'; END IF;

  PERFORM set_config('vehicle_service.analysis', 'on', TRUE);
  UPDATE vs_job_card_problems SET analysis_done_at = timezone('utc', now()), findings = btrim(p_findings) WHERE id = p_problem;
  PERFORM set_config('vehicle_service.analysis', 'off', TRUE);
  PERFORM vs_refresh_job_card_deviations(card.id);
END;
$$;

-- No quoting before the analysis is finished.
CREATE FUNCTION "vs_job_card_quote_lines_analysis_check" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM vs_job_card_problems p WHERE p.id = NEW.problem_id AND p.needs_analysis AND p.analysis_done_at IS NULL) THEN
    RAISE EXCEPTION 'Finish the analysis of this problem before quoting it';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION vs_job_card_quote_lines_analysis_check() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER "vs_job_card_quote_lines_analysis_check" BEFORE INSERT OR UPDATE ON "vs_job_card_quote_lines"
  FOR EACH ROW EXECUTE FUNCTION "vs_job_card_quote_lines_analysis_check"();

-- Issue: every problem's analysis finished.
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

-- Decide: a problem found later that needs analysis is approved only after the analysis.
CREATE OR REPLACE FUNCTION "vs_decide_problem" ("p_problem" uuid, "p_decision" text, "p_via" text, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  quote vs_job_card_quotations%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to record the customer''s decision';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('pending', 'approved', 'declined') THEN
    RAISE EXCEPTION 'The decision must be approved, declined or pending';
  END IF;
  SELECT jc.* INTO card FROM vs_job_cards jc JOIN vs_job_card_problems p ON p.job_card_id = jc.id WHERE p.id = p_problem FOR UPDATE OF jc;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Problem not found'; END IF;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  IF card.phase = 'inspection' THEN RAISE EXCEPTION 'Issue a quotation before recording the customer''s decision'; END IF;
  IF p_decision <> 'pending' AND (p_via IS NULL OR p_via NOT IN ('phone', 'whatsapp', 'sms', 'email', 'in_person')) THEN
    RAISE EXCEPTION 'Say how the customer gave the decision';
  END IF;
  IF p_decision = 'approved' AND EXISTS (SELECT 1 FROM vs_job_card_problems WHERE id = p_problem AND needs_analysis AND analysis_done_at IS NULL) THEN
    RAISE EXCEPTION 'Finish the analysis of this problem before it is approved';
  END IF;

  SELECT * INTO quote FROM vs_job_card_quotations WHERE job_card_id = card.id ORDER BY version DESC LIMIT 1;
  IF card.phase = 'quotation' THEN
    IF quote.id IS NULL THEN RAISE EXCEPTION 'Issue a quotation before recording the customer''s decision'; END IF;
    IF NOT quote.problems @> jsonb_build_array(jsonb_build_object('id', p_problem)) THEN
      RAISE EXCEPTION 'This problem is not on the latest quotation; issue a new version first';
    END IF;
  END IF;

  PERFORM set_config('vehicle_service.approval', 'on', TRUE);
  IF p_decision = 'pending' THEN
    UPDATE vs_job_card_problems SET approval = 'pending', approval_via = NULL, approval_note = NULL, approval_at = NULL, approval_by = NULL, approval_quotation_id = NULL
     WHERE id = p_problem;
  ELSE
    UPDATE vs_job_card_problems SET approval = p_decision, approval_via = p_via, approval_note = NULLIF(btrim(p_note), ''),
           approval_at = timezone('utc', now()), approval_by = auth.uid(), approval_quotation_id = quote.id
     WHERE id = p_problem;
  END IF;
  PERFORM set_config('vehicle_service.approval', 'off', TRUE);
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- 2. Charges during the work, with GST
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "vs_job_card_spares"
  ADD COLUMN "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  ADD CONSTRAINT "vs_job_card_spares_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric));
ALTER TABLE "vs_job_card_labour"
  ADD COLUMN "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  ADD CONSTRAINT "vs_job_card_labour_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric));

-- Open, past quotation: approved work is being done and can be charged.
CREATE FUNCTION "vs_job_card_chargeable" ("p_job_card" uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
  SELECT EXISTS (SELECT 1 FROM vs_job_cards WHERE id = p_job_card AND status = 'open' AND phase NOT IN ('inspection', 'quotation'));
$$;

CREATE POLICY "Labour recorded during work" ON "vs_job_card_labour" AS PERMISSIVE FOR ALL TO PUBLIC
  USING ((vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text)) AND vs_job_card_chargeable(job_card_id))
  WITH CHECK ((vehicle_service_can('manage_job_cards'::text) OR vehicle_service_can('record_job_charges'::text)) AND vs_job_card_chargeable(job_card_id));

-- Charges only on approved problems (declined = advised work; pending = not yet agreed).
CREATE FUNCTION "vs_job_card_charges_problem_approval" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  a TEXT;
BEGIN
  SELECT approval INTO a FROM vs_job_card_problems WHERE id = NEW.problem_id;
  IF a = 'declined' THEN RAISE EXCEPTION 'The customer declined this problem; it is advised work only'; END IF;
  IF a = 'pending' THEN RAISE EXCEPTION 'Record the customer''s approval of this problem before charging it'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION vs_job_card_charges_problem_approval() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER "vs_job_card_spares_problem_approval" BEFORE INSERT OR UPDATE OF problem_id ON "vs_job_card_spares"
  FOR EACH ROW EXECUTE FUNCTION "vs_job_card_charges_problem_approval"();
CREATE TRIGGER "vs_job_card_labour_problem_approval" BEFORE INSERT OR UPDATE OF problem_id ON "vs_job_card_labour"
  FOR EACH ROW EXECUTE FUNCTION "vs_job_card_charges_problem_approval"();

DROP FUNCTION "vs_add_job_card_spare"(uuid, text, text, integer, numeric);
CREATE FUNCTION "vs_add_job_card_spare" ("p_problem" uuid, "p_description" text, "p_part_no" text, "p_quantity" integer, "p_unit_price" numeric, "p_gst_pct" numeric DEFAULT 18) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  spare_id UUID;
BEGIN
  IF p_description IS NULL OR btrim(p_description) = '' THEN
    RAISE EXCEPTION 'Describe the spare';
  END IF;
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be at least 1';
  END IF;
  IF p_unit_price IS NULL OR p_unit_price < 0 THEN
    RAISE EXCEPTION 'Enter a unit price of 0 or more';
  END IF;
  IF p_gst_pct IS NULL OR p_gst_pct < 0 OR p_gst_pct > 100 THEN
    RAISE EXCEPTION 'GST must be between 0 and 100 %%';
  END IF;

  SELECT jc.* INTO card FROM vs_job_cards jc
    JOIN vs_job_card_problems p ON p.job_card_id = jc.id
    WHERE p.id = p_problem
    FOR UPDATE OF jc;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Problem not found'; END IF;
  IF card.status = 'completed' THEN
    IF NOT vehicle_service_can('record_job_charges') THEN RAISE EXCEPTION 'You are not allowed to record spares'; END IF;
  ELSIF card.status = 'open' AND card.phase NOT IN ('inspection', 'quotation') THEN
    IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
      RAISE EXCEPTION 'You are not allowed to record spares';
    END IF;
  ELSE
    RAISE EXCEPTION 'Spares can be recorded once the work is approved and planned, or after the job card is completed';
  END IF;

  INSERT INTO vs_job_card_spares (job_card_id, problem_id, description, part_no, quantity, unit_price, gst_pct, entered_by)
  VALUES (card.id, p_problem, btrim(p_description), NULLIF(btrim(p_part_no), ''), p_quantity, p_unit_price, p_gst_pct, auth.uid())
  RETURNING id INTO spare_id;

  RETURN spare_id;
END;
$$;

CREATE OR REPLACE FUNCTION "vs_remove_job_card_spare" ("p_spare" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  spare vs_job_card_spares%ROWTYPE;
  card vs_job_cards%ROWTYPE;
  location_branch UUID;
BEGIN
  SELECT * INTO spare FROM vs_job_card_spares WHERE id = p_spare;
  IF spare.id IS NULL THEN RAISE EXCEPTION 'Spare not found'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = spare.job_card_id FOR UPDATE;
  IF card.status = 'completed' THEN
    IF NOT vehicle_service_can('record_job_charges') THEN RAISE EXCEPTION 'You are not allowed to remove spares'; END IF;
  ELSIF card.status = 'open' AND card.phase NOT IN ('inspection', 'quotation') THEN
    IF NOT (vehicle_service_can('manage_job_cards') OR vehicle_service_can('record_job_charges')) THEN
      RAISE EXCEPTION 'You are not allowed to remove spares';
    END IF;
  ELSE
    RAISE EXCEPTION 'Spares can be changed only during the work or while the job card is completed (it is %)', card.status;
  END IF;

  IF spare.inventory_transaction_id IS NOT NULL THEN
    SELECT branch_id INTO location_branch FROM inventory_locations WHERE id = spare.location_id;
    INSERT INTO inventory_transactions (item_id, transaction_type, quantity, unit_price, reference_number, reference_type,
                                        notes, created_by, branch_id, location_id)
    -- No unit_price: a priced "in" would add a purchase cost layer (update_cost_layers_on_purchase,
    -- migration 10) at the selling price. The "out" consumed no cost layer, so the return adds none.
    VALUES (spare.item_id, 'in', spare.quantity, NULL, card.job_card_no, 'job_card',
            'Spare removed from job card ' || card.job_card_no || ' (returned to stock)', auth.uid(), location_branch, spare.location_id);
  END IF;

  DELETE FROM vs_job_card_spares WHERE id = p_spare;
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- 3. Quote vs actual, analysis overrun: new deviation kinds
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "vs_job_card_deviations"
  ADD COLUMN "planned_amount" numeric(14,2) NULL,
  ADD COLUMN "actual_amount" numeric(14,2) NULL,
  DROP CONSTRAINT "vs_job_card_deviations_kind_check",
  ADD CONSTRAINT "vs_job_card_deviations_kind_check" CHECK (
    ((kind = 'stage'::text) AND (stage_id IS NOT NULL) AND (phase IS NULL))
    OR ((kind = 'problem'::text) AND (problem_id IS NOT NULL) AND (stage_id IS NULL) AND (phase IS NULL))
    OR ((kind = 'phase'::text) AND (phase IS NOT NULL) AND (stage_id IS NULL) AND (problem_id IS NULL))
    OR ((kind = 'delivery'::text) AND (stage_id IS NULL) AND (problem_id IS NULL) AND (phase IS NULL))
    OR ((kind = 'analysis'::text) AND (problem_id IS NOT NULL) AND (stage_id IS NULL) AND (phase IS NULL))
    OR ((kind = 'quote'::text) AND (problem_id IS NOT NULL) AND (stage_id IS NULL) AND (phase IS NULL) AND (planned_amount IS NOT NULL) AND (actual_amount IS NOT NULL))
  );
COMMENT ON COLUMN "vs_job_card_deviations"."planned_amount" IS 'Kind quote: quoted total incl. GST of the problem (planned/actual minutes are 0).';
COMMENT ON COLUMN "vs_job_card_deviations"."actual_amount" IS 'Kind quote: actual charges incl. GST of the problem.';

DROP FUNCTION "vs_job_card_deviation_candidates"(uuid);
CREATE FUNCTION "vs_job_card_deviation_candidates" ("p_job_card" uuid) RETURNS TABLE ("kind" text, "stage_id" uuid, "problem_id" uuid, "phase" text, "planned_minutes" numeric, "actual_minutes" numeric, "planned_amount" numeric, "actual_amount" numeric) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
WITH card AS (
    SELECT jc.id, jc.service_type_id, jc.branch_id, jc.received_at, jc.delivered_at,
           COALESCE(jc.revised_delivery_at, jc.firm_delivery_at, jc.expected_delivery_at) AS promise,
           1 + st.deviation_tolerance_pct / 100.0 AS factor
      FROM vs_job_cards jc JOIN vs_service_types st ON st.id = jc.service_type_id
     WHERE jc.id = p_job_card
  ),
  stage_time AS (
    SELECT l.stage_id, l.problem_id, sum(l.minutes) AS actual
      FROM vs_job_card_stage_logs l
     WHERE l.job_card_id = p_job_card AND l.ended_at IS NOT NULL
     GROUP BY l.stage_id, l.problem_id
  ),
  problem_time AS (
    SELECT l.problem_id, sum(l.minutes) AS actual
      FROM vs_job_card_stage_logs l
     WHERE l.job_card_id = p_job_card AND l.ended_at IS NOT NULL AND l.problem_id IS NOT NULL
     GROUP BY l.problem_id
  ),
  phase_time AS (
    SELECT pl.phase, sum(vs_working_minutes(card.branch_id, pl.entered_at, pl.left_at)) AS actual
      FROM vs_job_card_phase_log pl CROSS JOIN card
     WHERE pl.job_card_id = p_job_card AND pl.left_at IS NOT NULL
     GROUP BY pl.phase
  ),
  quoted AS (
    -- Quoted total incl. GST per approved problem that was on the quotation it was approved on.
    SELECT p.id AS problem_id,
           COALESCE((SELECT sum((l->>'amount')::numeric + (l->>'gst_amount')::numeric)
                       FROM jsonb_array_elements(q.lines) l WHERE l->>'problem_id' = p.id::text), 0) AS amount
      FROM vs_job_card_problems p JOIN vs_job_card_quotations q ON q.id = p.approval_quotation_id
     WHERE p.job_card_id = p_job_card AND p.approval = 'approved'
       AND q.problems @> jsonb_build_array(jsonb_build_object('id', p.id))
  ),
  charged AS (
    SELECT c.problem_id, sum(c.amount) AS amount FROM (
      SELECT s.problem_id, round(s.amount * (1 + s.gst_pct / 100), 2) AS amount FROM vs_job_card_spares s WHERE s.job_card_id = p_job_card
      UNION ALL
      SELECT b.problem_id, round(b.amount * (1 + b.gst_pct / 100), 2) FROM vs_job_card_labour b WHERE b.job_card_id = p_job_card
    ) c GROUP BY c.problem_id
  )
  SELECT 'stage'::text, s.id, t.problem_id, NULL::text, s.standard_minutes, round(t.actual, 1), NULL::numeric, NULL::numeric
    FROM stage_time t JOIN vs_stages s ON s.id = t.stage_id CROSS JOIN card
   WHERE s.standard_minutes IS NOT NULL AND t.actual > s.standard_minutes * card.factor
  UNION ALL
  SELECT 'problem'::text, NULL::uuid, p.id, NULL::text, round(p.estimated_hours * 60, 1), round(t.actual, 1), NULL::numeric, NULL::numeric
    FROM problem_time t JOIN vs_job_card_problems p ON p.id = t.problem_id CROSS JOIN card
   WHERE p.estimated_hours IS NOT NULL AND t.actual > p.estimated_hours * 60 * card.factor
  UNION ALL
  SELECT 'phase'::text, NULL::uuid, NULL::uuid, t.phase, round(lim.limit_hours * 60, 1), round(t.actual, 1), NULL::numeric, NULL::numeric
    FROM phase_time t CROSS JOIN card
    JOIN vs_phase_limits lim ON lim.service_type_id = card.service_type_id AND lim.phase = t.phase
   WHERE t.actual > lim.limit_hours * 60 * card.factor
  UNION ALL
  SELECT 'delivery'::text, NULL::uuid, NULL::uuid, NULL::text,
         round(EXTRACT(epoch FROM (card.promise - card.received_at)) / 60, 1),
         round(EXTRACT(epoch FROM (card.delivered_at - card.received_at)) / 60, 1), NULL::numeric, NULL::numeric
    FROM card
   WHERE card.delivered_at IS NOT NULL AND card.promise IS NOT NULL AND card.delivered_at > card.promise
  UNION ALL
  SELECT 'analysis'::text, NULL::uuid, p.id, NULL::text, round(p.analysis_hours * 60, 1),
         round(vs_working_minutes(card.branch_id, p.analysis_started_at, p.analysis_done_at), 1), NULL::numeric, NULL::numeric
    FROM vs_job_card_problems p CROSS JOIN card
   WHERE p.job_card_id = p_job_card AND p.analysis_hours IS NOT NULL AND p.analysis_done_at IS NOT NULL
     AND vs_working_minutes(card.branch_id, p.analysis_started_at, p.analysis_done_at) > p.analysis_hours * 60 * card.factor
  UNION ALL
  SELECT 'quote'::text, NULL::uuid, q.problem_id, NULL::text, 0::numeric, 0::numeric, round(q.amount, 2), round(c.amount, 2)
    FROM quoted q JOIN charged c ON c.problem_id = q.problem_id CROSS JOIN card
   WHERE c.amount > round(q.amount * card.factor, 2);
$$;

CREATE OR REPLACE FUNCTION "vs_refresh_job_card_deviations" ("p_job_card" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  INSERT INTO vs_job_card_deviations (job_card_id, kind, stage_id, problem_id, phase, planned_minutes, actual_minutes, planned_amount, actual_amount)
  SELECT p_job_card, c.kind, c.stage_id, c.problem_id, c.phase, c.planned_minutes, c.actual_minutes, c.planned_amount, c.actual_amount
    FROM vs_job_card_deviation_candidates(p_job_card) c
  ON CONFLICT (job_card_id, kind, stage_id, problem_id, phase)
  DO UPDATE SET planned_minutes = EXCLUDED.planned_minutes, actual_minutes = EXCLUDED.actual_minutes,
                planned_amount = EXCLUDED.planned_amount, actual_amount = EXCLUDED.actual_amount;

  DELETE FROM vs_job_card_deviations d
   WHERE d.job_card_id = p_job_card
     AND NOT EXISTS (
       SELECT 1 FROM vs_job_card_deviation_candidates(p_job_card) c
        WHERE c.kind = d.kind AND c.stage_id IS NOT DISTINCT FROM d.stage_id
          AND c.problem_id IS NOT DISTINCT FROM d.problem_id AND c.phase IS NOT DISTINCT FROM d.phase);
END;
$$;

-- Charges change the quote comparison.
CREATE FUNCTION "vs_job_card_charges_after_write" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  PERFORM vs_refresh_job_card_deviations(COALESCE(NEW.job_card_id, OLD.job_card_id));
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION vs_job_card_charges_after_write() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER "vs_job_card_spares_after_write" AFTER INSERT OR DELETE OR UPDATE ON "vs_job_card_spares"
  FOR EACH ROW EXECUTE FUNCTION "vs_job_card_charges_after_write"();
CREATE TRIGGER "vs_job_card_labour_after_write" AFTER INSERT OR DELETE OR UPDATE ON "vs_job_card_labour"
  FOR EACH ROW EXECUTE FUNCTION "vs_job_card_charges_after_write"();

-- ---------------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION vs_start_problem_analysis(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_start_problem_analysis(uuid, uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_finish_problem_analysis(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_finish_problem_analysis(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_job_card_chargeable(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_job_card_chargeable(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_add_job_card_spare(uuid, text, text, integer, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_add_job_card_spare(uuid, text, text, integer, numeric, numeric) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_job_card_deviation_candidates(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION vs_job_card_deviation_candidates(uuid) TO service_role;
