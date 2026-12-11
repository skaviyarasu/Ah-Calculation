-- KAN-91 (PR 1): quotation, per-problem customer approval and the firm promise (TPS).
--   * Service types get a labour rate and labour GST %; problem types get standard spares (prefill).
--   * Quote lines (spares / labour, GST % per line) are prepared per problem while the job card is
--     open and in inspection or quotation.
--   * vs_issue_quotation snapshots the lines into a numbered version (QT-<job card no>[/n]) with the
--     expected delivery; issuing again resets the customer's decisions.
--   * vs_decide_problem records approve / decline per problem (declined = advised work, kept).
--   * vs_confirm_quotation sets the FIRM promise and moves the card on; on-time is measured
--     against it. The intake promise (expected_delivery_at) stays as the provisional one.

-- Labour rate and GST on service types.
ALTER TABLE "vs_service_types"
  ADD COLUMN "labour_rate" numeric(14,2) NULL,
  ADD COLUMN "labour_gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  ADD CONSTRAINT "vs_service_types_labour_rate_check" CHECK ((labour_rate IS NULL) OR (labour_rate >= (0)::numeric)),
  ADD CONSTRAINT "vs_service_types_labour_gst_pct_check" CHECK ((labour_gst_pct >= (0)::numeric) AND (labour_gst_pct <= (100)::numeric));
COMMENT ON COLUMN "vs_service_types"."labour_rate" IS 'Labour rate per hour used to prefill quoted labour (hours x rate).';

-- Standard spares per problem type (prefill for quotations).
CREATE TABLE "vs_problem_type_spares" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "problem_type_id" uuid NOT NULL,
  "description" text NOT NULL,
  "part_no" text NULL,
  "quantity" numeric(10,2) NOT NULL DEFAULT 1,
  "unit_price" numeric(14,2) NOT NULL DEFAULT 0,
  "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_problem_type_spares_problem_type_id_fkey" FOREIGN KEY ("problem_type_id") REFERENCES "vs_problem_types" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_problem_type_spares_description_check" CHECK (btrim(description) <> ''::text),
  CONSTRAINT "vs_problem_type_spares_quantity_check" CHECK (quantity > (0)::numeric),
  CONSTRAINT "vs_problem_type_spares_unit_price_check" CHECK (unit_price >= (0)::numeric),
  CONSTRAINT "vs_problem_type_spares_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric))
);
CREATE INDEX "vs_problem_type_spares_type_idx" ON "vs_problem_type_spares" ("problem_type_id");
COMMENT ON TABLE "vs_problem_type_spares" IS 'Standard spares of a problem type, copied into a quotation as a starting point.';
ALTER TABLE "vs_problem_type_spares" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Problem type spares readable" ON "vs_problem_type_spares" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Problem type spares managed" ON "vs_problem_type_spares" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));

-- Issued quotation versions (read-only; written by vs_issue_quotation).
CREATE TABLE "vs_job_card_quotations" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "version" integer NOT NULL,
  "quote_no" text NOT NULL,
  "expected_delivery_at" timestamptz NOT NULL,
  "notes" text NULL,
  "problems" jsonb NOT NULL,
  "lines" jsonb NOT NULL,
  "subtotal" numeric(14,2) NOT NULL,
  "gst_total" numeric(14,2) NOT NULL,
  "total" numeric(14,2) NOT NULL,
  "issued_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "issued_by" uuid NOT NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_quotations_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_quotations_issued_by_fkey" FOREIGN KEY ("issued_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_quotations_version_check" CHECK (version > 0)
);
CREATE UNIQUE INDEX "vs_job_card_quotations_version_key" ON "vs_job_card_quotations" ("job_card_id", "version");
CREATE UNIQUE INDEX "vs_job_card_quotations_quote_no_key" ON "vs_job_card_quotations" ("quote_no");
COMMENT ON TABLE "vs_job_card_quotations" IS 'Quotation versions given to the customer: a snapshot of the problems, lines and totals at issue time.';
ALTER TABLE "vs_job_card_quotations" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Quotations readable" ON "vs_job_card_quotations" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

-- Customer approval per problem (changed only by vs_issue_quotation / vs_decide_problem).
ALTER TABLE "vs_job_card_problems"
  ADD COLUMN "approval" text NOT NULL DEFAULT 'pending',
  ADD COLUMN "approval_via" text NULL,
  ADD COLUMN "approval_note" text NULL,
  ADD COLUMN "approval_at" timestamptz NULL,
  ADD COLUMN "approval_by" uuid NULL,
  ADD COLUMN "approval_quotation_id" uuid NULL,
  ADD CONSTRAINT "vs_job_card_problems_approval_check" CHECK (approval = ANY (ARRAY['pending'::text, 'approved'::text, 'declined'::text])),
  ADD CONSTRAINT "vs_job_card_problems_approval_via_check" CHECK ((approval_via IS NULL) OR (approval_via = ANY (ARRAY['phone'::text, 'whatsapp'::text, 'sms'::text, 'email'::text, 'in_person'::text]))),
  ADD CONSTRAINT "vs_job_card_problems_approval_by_fkey" FOREIGN KEY ("approval_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  ADD CONSTRAINT "vs_job_card_problems_approval_quotation_id_fkey" FOREIGN KEY ("approval_quotation_id") REFERENCES "vs_job_card_quotations" ("id") ON UPDATE NO ACTION ON DELETE SET NULL;
COMMENT ON COLUMN "vs_job_card_problems"."approval" IS 'Customer decision: pending / approved / declined (declined = advised work, kept on the card).';

-- Existing problems: approved unless the card is still before or in its quotation phase.
UPDATE vs_job_card_problems p SET approval = 'approved'
  FROM vs_job_cards jc JOIN vs_service_types st ON st.id = jc.service_type_id
 WHERE jc.id = p.job_card_id
   AND (NOT ('quotation' = ANY (st.phases)) OR jc.status <> 'open' OR jc.phase NOT IN ('inspection', 'quotation'));

-- Firm promise on the job card (set only by vs_confirm_quotation).
ALTER TABLE "vs_job_cards"
  ADD COLUMN "firm_delivery_at" timestamptz NULL,
  ADD COLUMN "firm_set_at" timestamptz NULL,
  ADD COLUMN "firm_set_by" uuid NULL,
  ADD CONSTRAINT "vs_job_cards_firm_set_by_fkey" FOREIGN KEY ("firm_set_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION;
COMMENT ON COLUMN "vs_job_cards"."expected_delivery_at" IS 'Provisional promise given at intake.';
COMMENT ON COLUMN "vs_job_cards"."firm_delivery_at" IS 'Firm promise confirmed with the customer''s approval of the quotation; on-time is measured against it.';

-- Quote lines are prepared while the card is open and in inspection or quotation.
CREATE FUNCTION "vs_job_card_quotable" ("p_job_card" uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
  SELECT EXISTS (SELECT 1 FROM vs_job_cards WHERE id = p_job_card AND status = 'open' AND phase IN ('inspection', 'quotation'));
$$;

CREATE TABLE "vs_job_card_quote_lines" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "problem_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "description" text NOT NULL,
  "part_no" text NULL,
  "quantity" numeric(10,2) NOT NULL,
  "unit_price" numeric(14,2) NOT NULL DEFAULT 0,
  "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  "amount" numeric(14,2) NULL GENERATED ALWAYS AS (round(quantity * unit_price, 2)) STORED,
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_by" uuid NOT NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_quote_lines_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_quote_lines_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_quote_lines_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_quote_lines_kind_check" CHECK (kind = ANY (ARRAY['spare'::text, 'labour'::text])),
  CONSTRAINT "vs_job_card_quote_lines_description_check" CHECK (btrim(description) <> ''::text),
  CONSTRAINT "vs_job_card_quote_lines_quantity_check" CHECK (quantity > (0)::numeric),
  CONSTRAINT "vs_job_card_quote_lines_unit_price_check" CHECK (unit_price >= (0)::numeric),
  CONSTRAINT "vs_job_card_quote_lines_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric))
);
CREATE INDEX "vs_job_card_quote_lines_card_idx" ON "vs_job_card_quote_lines" ("job_card_id");
CREATE INDEX "vs_job_card_quote_lines_problem_idx" ON "vs_job_card_quote_lines" ("problem_id");
COMMENT ON TABLE "vs_job_card_quote_lines" IS 'Quotation lines being prepared per problem (spare: quantity x unit price; labour: hours x rate). Issued versions are in vs_job_card_quotations.';
ALTER TABLE "vs_job_card_quote_lines" ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER "vs_job_card_quote_lines_problem_check" BEFORE INSERT OR UPDATE ON "vs_job_card_quote_lines" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_child_matches_problem"();
CREATE POLICY "Quote lines readable" ON "vs_job_card_quote_lines" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Quote lines prepared by advisors" ON "vs_job_card_quote_lines" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) AND vs_job_card_quotable(job_card_id)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND vs_job_card_quotable(job_card_id));

-- Approval columns change only through the quotation functions; new problems start pending
-- when the service type uses a quotation phase, else approved.
CREATE FUNCTION "vs_job_card_problems_approval_guard" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF current_setting('vehicle_service.approval', TRUE) IS NOT DISTINCT FROM 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.approval := CASE WHEN EXISTS (
        SELECT 1 FROM vs_job_cards jc JOIN vs_service_types st ON st.id = jc.service_type_id
         WHERE jc.id = NEW.job_card_id AND 'quotation' = ANY (st.phases)
      ) THEN 'pending' ELSE 'approved' END;
    NEW.approval_via := NULL; NEW.approval_note := NULL; NEW.approval_at := NULL; NEW.approval_by := NULL; NEW.approval_quotation_id := NULL;
    RETURN NEW;
  END IF;
  IF NEW.approval IS DISTINCT FROM OLD.approval OR NEW.approval_via IS DISTINCT FROM OLD.approval_via
     OR NEW.approval_note IS DISTINCT FROM OLD.approval_note OR NEW.approval_at IS DISTINCT FROM OLD.approval_at
     OR NEW.approval_by IS DISTINCT FROM OLD.approval_by OR NEW.approval_quotation_id IS DISTINCT FROM OLD.approval_quotation_id THEN
    RAISE EXCEPTION 'Use the Quotation tab to record the customer''s decision';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "vs_job_card_problems_approval_guard" BEFORE INSERT OR UPDATE ON "vs_job_card_problems" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_approval_guard"();

-- No work is logged on a problem the customer declined.
CREATE FUNCTION "vs_job_card_stage_logs_problem_approval" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NEW.problem_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.problem_id IS DISTINCT FROM OLD.problem_id)
     AND EXISTS (SELECT 1 FROM vs_job_card_problems p WHERE p.id = NEW.problem_id AND p.approval = 'declined') THEN
    RAISE EXCEPTION 'The customer declined this problem; it is advised work only';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "vs_job_card_stage_logs_problem_approval" BEFORE INSERT OR UPDATE ON "vs_job_card_stage_logs" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_stage_logs_problem_approval"();

-- Issue a quotation version: snapshot of problems and lines, totals, QT- number. Resets decisions.
CREATE FUNCTION "vs_issue_quotation" ("p_job_card" uuid, "p_expected_delivery_at" timestamptz, "p_notes" text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  v INTEGER;
  qid UUID;
  probs JSONB;
  lns JSONB;
  sub NUMERIC(14,2);
  gst NUMERIC(14,2);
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

-- Record the customer's decision on one problem.
CREATE FUNCTION "vs_decide_problem" ("p_problem" uuid, "p_decision" text, "p_via" text, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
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

-- Confirm the approved set with the firm promise and move the card past the quotation phase.
CREATE FUNCTION "vs_confirm_quotation" ("p_job_card" uuid, "p_firm_delivery_at" timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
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
  SELECT count(*) INTO n FROM vs_job_card_problems WHERE job_card_id = card.id AND approval = 'pending';
  IF n > 0 THEN RAISE EXCEPTION 'Record the customer''s decision on every problem first (% pending)', n; END IF;
  IF NOT EXISTS (SELECT 1 FROM vs_job_card_problems WHERE job_card_id = card.id AND approval = 'approved') THEN
    RAISE EXCEPTION 'The customer approved no problem; nothing to plan';
  END IF;

  SELECT t.phases INTO phases FROM vs_service_types t WHERE t.id = card.service_type_id;
  nxt := phases[array_position(phases, 'quotation') + 1];
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards
     SET firm_delivery_at = p_firm_delivery_at, firm_set_at = timezone('utc', now()), firm_set_by = auth.uid(),
         revised_delivery_at = NULL, phase = COALESCE(nxt, phase)
   WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;

-- Moving forward from quotation goes through vs_confirm_quotation.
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
      SELECT count(*) INTO n FROM vs_job_card_checks WHERE job_card_id = p_job_card AND result IS NULL;
      IF n > 0 THEN RAISE EXCEPTION 'Answer every check first (% not answered)', n; END IF;
    ELSIF card.phase = 'quotation' THEN
      RAISE EXCEPTION 'Confirm the customer''s approval and the firm promise on the Quotation tab';
    END IF;
  ELSE
    RAISE EXCEPTION 'Move one phase at a time';
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET phase = p_phase WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;

-- The firm promise is protected like the other promise columns.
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
       OR NEW.job_card_no IS DISTINCT FROM OLD.job_card_no OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Use complete / close / reopen to change the status of a job card';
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

-- Revisions start from the promise in force: revised, else firm, else provisional.
CREATE OR REPLACE FUNCTION "vs_revise_job_card_delivery" ("p_job_card" uuid, "p_revised_at" timestamptz, "p_reason" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  current_promise TIMESTAMPTZ;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to revise delivery dates';
  END IF;
  IF p_revised_at IS NULL THEN RAISE EXCEPTION 'Enter the revised delivery date'; END IF;
  IF p_reason IS NULL OR trim(p_reason) = '' THEN RAISE EXCEPTION 'Enter the reason for the revision'; END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.delivered_at IS NOT NULL THEN RAISE EXCEPTION 'The vehicle has already been delivered'; END IF;
  IF card.status = 'closed' THEN RAISE EXCEPTION 'The job card is closed'; END IF;
  current_promise := COALESCE(card.revised_delivery_at, card.firm_delivery_at, card.expected_delivery_at);
  IF current_promise IS NULL THEN
    RAISE EXCEPTION 'Set the expected delivery date first (edit the job card details)';
  END IF;
  IF p_revised_at = current_promise THEN
    RAISE EXCEPTION 'The revised date is the same as the current one';
  END IF;

  INSERT INTO vs_job_card_delivery_revisions (job_card_id, previous_delivery_at, revised_delivery_at, reason, revised_by)
  VALUES (card.id, current_promise, p_revised_at, trim(p_reason), auth.uid());

  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET revised_delivery_at = p_revised_at WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;

-- A delivery deviation compares with the promise in force (revised, else firm, else provisional).
CREATE OR REPLACE FUNCTION "vs_job_card_deviation_candidates" ("p_job_card" uuid) RETURNS TABLE ("kind" text, "stage_id" uuid, "problem_id" uuid, "phase" text, "planned_minutes" numeric, "actual_minutes" numeric) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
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
  )
  SELECT 'stage'::text, s.id, t.problem_id, NULL::text, s.standard_minutes, round(t.actual, 1)
    FROM stage_time t JOIN vs_stages s ON s.id = t.stage_id CROSS JOIN card
   WHERE s.standard_minutes IS NOT NULL AND t.actual > s.standard_minutes * card.factor
  UNION ALL
  SELECT 'problem'::text, NULL::uuid, p.id, NULL::text, round(p.estimated_hours * 60, 1), round(t.actual, 1)
    FROM problem_time t JOIN vs_job_card_problems p ON p.id = t.problem_id CROSS JOIN card
   WHERE p.estimated_hours IS NOT NULL AND t.actual > p.estimated_hours * 60 * card.factor
  UNION ALL
  SELECT 'phase'::text, NULL::uuid, NULL::uuid, t.phase, round(lim.limit_hours * 60, 1), round(t.actual, 1)
    FROM phase_time t CROSS JOIN card
    JOIN vs_phase_limits lim ON lim.service_type_id = card.service_type_id AND lim.phase = t.phase
   WHERE t.actual > lim.limit_hours * 60 * card.factor
  UNION ALL
  SELECT 'delivery'::text, NULL::uuid, NULL::uuid, NULL::text,
         round(EXTRACT(epoch FROM (card.promise - card.received_at)) / 60, 1),
         round(EXTRACT(epoch FROM (card.delivered_at - card.received_at)) / 60, 1)
    FROM card
   WHERE card.delivered_at IS NOT NULL AND card.promise IS NOT NULL AND card.delivered_at > card.promise;
$$;

-- Deviations are refreshed when the firm promise changes too.
CREATE OR REPLACE FUNCTION "vs_job_cards_track_phase" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  at TIMESTAMPTZ := timezone('utc', now());
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO vs_job_card_phase_log (job_card_id, phase, entered_at) VALUES (NEW.id, NEW.phase, NEW.created_at);
    RETURN NULL;
  END IF;

  IF OLD.status = 'open' AND NEW.status <> 'open' THEN
    UPDATE vs_job_card_phase_log SET left_at = at WHERE job_card_id = NEW.id AND left_at IS NULL;
  ELSIF OLD.status <> 'open' AND NEW.status = 'open' THEN
    INSERT INTO vs_job_card_phase_log (job_card_id, phase, entered_at) VALUES (NEW.id, NEW.phase, at);
  ELSIF NEW.status = 'open' AND NEW.phase IS DISTINCT FROM OLD.phase THEN
    UPDATE vs_job_card_phase_log SET left_at = at WHERE job_card_id = NEW.id AND left_at IS NULL;
    INSERT INTO vs_job_card_phase_log (job_card_id, phase, entered_at) VALUES (NEW.id, NEW.phase, at);
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status OR NEW.phase IS DISTINCT FROM OLD.phase
     OR NEW.delivered_at IS DISTINCT FROM OLD.delivered_at
     OR NEW.expected_delivery_at IS DISTINCT FROM OLD.expected_delivery_at
     OR NEW.firm_delivery_at IS DISTINCT FROM OLD.firm_delivery_at
     OR NEW.revised_delivery_at IS DISTINCT FROM OLD.revised_delivery_at THEN
    PERFORM vs_refresh_job_card_deviations(NEW.id);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION vs_job_card_quotable(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_job_card_quotable(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_issue_quotation(uuid, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_issue_quotation(uuid, timestamptz, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_decide_problem(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_decide_problem(uuid, text, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_confirm_quotation(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_confirm_quotation(uuid, timestamptz) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_job_card_problems_approval_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION vs_job_card_stage_logs_problem_approval() FROM PUBLIC, anon, authenticated;
