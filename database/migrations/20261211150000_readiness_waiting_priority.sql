-- KAN-92 (TPS): ready to start, waiting reasons, priority by slack.
--
-- 1. Readiness per approved problem, entered by hand (inventory is not connected):
--    spares not checked / in hand / to order / ordered (ETA); outsourced work with a vendor,
--    sent, due and returned times. A problem is ready when its spares are in hand and any
--    outsourced work is back.
-- 2. Ready-to-start gate: the job card moves into In service only when every approved problem
--    is ready and no problem awaits the customer's decision.
-- 3. Waiting reasons: the advisor records why an open job card is waiting (set-up list); the
--    reason ends when work starts again or the card leaves Open. Obvious reasons are derived in
--    the app (spares, vendor, customer decision, analysis).
-- 4. At-risk buffer per service type for the priority board (projection is done in the app on
--    the shop calendar).

-- ---------------------------------------------------------------------------------------------
-- Vendors for outsourced work
-- ---------------------------------------------------------------------------------------------
CREATE TABLE "vs_vendors" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "contact_name" text NULL,
  "phone" text NULL,
  "usual_days" integer NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_vendors_name_check" CHECK (btrim(name) <> ''::text),
  CONSTRAINT "vs_vendors_usual_days_check" CHECK ((usual_days IS NULL) OR (usual_days > 0))
);
CREATE UNIQUE INDEX "vs_vendors_name_idx" ON "vs_vendors" ((lower(name)));
COMMENT ON TABLE "vs_vendors" IS 'Outside vendors that take outsourced service work (KAN-92).';
ALTER TABLE "vs_vendors" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Vendors readable" ON "vs_vendors" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Vendors managed" ON "vs_vendors" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));

-- ---------------------------------------------------------------------------------------------
-- Readiness per problem
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "vs_problem_types"
  ADD COLUMN "is_outsourced" boolean NOT NULL DEFAULT false,
  ADD COLUMN "outsource_days" integer NULL,
  ADD CONSTRAINT "vs_problem_types_outsource_days_check" CHECK ((outsource_days IS NULL) OR (outsource_days > 0));
COMMENT ON COLUMN "vs_problem_types"."is_outsourced" IS 'Default for new problems of this type: the work is done by an outside vendor (KAN-92).';

ALTER TABLE "vs_service_types"
  ADD COLUMN "at_risk_buffer_hours" numeric(5,2) NOT NULL DEFAULT 4,
  ADD CONSTRAINT "vs_service_types_at_risk_buffer_hours_check" CHECK (at_risk_buffer_hours >= (0)::numeric);
COMMENT ON COLUMN "vs_service_types"."at_risk_buffer_hours" IS 'Priority board: a job card is At risk when its slack (shop working hours) is below this (KAN-92).';

ALTER TABLE "vs_job_card_problems"
  ADD COLUMN "spares_state" text NOT NULL DEFAULT 'not_checked',
  ADD COLUMN "spares_eta" timestamptz NULL,
  ADD COLUMN "spares_note" text NULL,
  ADD COLUMN "outsourced" boolean NOT NULL DEFAULT false,
  ADD COLUMN "outsource_vendor_id" uuid NULL,
  ADD COLUMN "outsource_sent_at" timestamptz NULL,
  ADD COLUMN "outsource_due_at" timestamptz NULL,
  ADD COLUMN "outsource_returned_at" timestamptz NULL,
  ADD CONSTRAINT "vs_job_card_problems_outsource_vendor_id_fkey" FOREIGN KEY ("outsource_vendor_id") REFERENCES "vs_vendors" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  ADD CONSTRAINT "vs_job_card_problems_spares_state_check" CHECK (spares_state = ANY (ARRAY['not_checked'::text, 'in_hand'::text, 'to_order'::text, 'ordered'::text])),
  ADD CONSTRAINT "vs_job_card_problems_spares_eta_check" CHECK ((spares_state <> 'ordered'::text) OR (spares_eta IS NOT NULL)),
  ADD CONSTRAINT "vs_job_card_problems_outsource_check" CHECK (
    (outsourced OR ((outsource_sent_at IS NULL) AND (outsource_returned_at IS NULL)))
    AND ((outsource_sent_at IS NULL) OR ((outsource_vendor_id IS NOT NULL) AND (outsource_due_at IS NOT NULL) AND (outsource_due_at >= outsource_sent_at)))
    AND ((outsource_returned_at IS NULL) OR ((outsource_sent_at IS NOT NULL) AND (outsource_returned_at >= outsource_sent_at)))
  );
CREATE INDEX "vs_job_card_problems_outsource_vendor_idx" ON "vs_job_card_problems" ("outsource_vendor_id");
COMMENT ON COLUMN "vs_job_card_problems"."spares_state" IS 'Readiness of spares, by hand (KAN-92): not_checked, in_hand (or none needed), to_order, ordered (with spares_eta).';
COMMENT ON COLUMN "vs_job_card_problems"."outsourced" IS 'Done by an outside vendor; ready when outsource_returned_at is set. Defaults from the problem type.';

-- Cards already past the gate, or no longer open, are ready.
UPDATE vs_job_card_problems p SET spares_state = 'in_hand'
  FROM vs_job_cards jc
 WHERE jc.id = p.job_card_id AND (jc.status <> 'open' OR jc.phase = 'in_service');

-- Type defaults now include outsourcing (before the work is sent out).
CREATE OR REPLACE FUNCTION "vs_job_card_problems_default_analysis" () RETURNS trigger LANGUAGE plpgsql SET "search_path" = public AS $$
BEGIN
  IF NEW.problem_type_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.problem_type_id IS DISTINCT FROM OLD.problem_type_id) THEN
    IF NEW.analysis_started_at IS NULL THEN
      SELECT t.needs_analysis, t.analysis_hours INTO NEW.needs_analysis, NEW.analysis_hours
        FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
      NEW.needs_analysis := COALESCE(NEW.needs_analysis, false);
    END IF;
    IF NEW.outsource_sent_at IS NULL THEN
      SELECT t.is_outsourced INTO NEW.outsourced FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
      NEW.outsourced := COALESCE(NEW.outsourced, false);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Approved problems that keep the job card from starting.
CREATE FUNCTION "vs_job_card_not_ready" ("p_job_card" uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
  SELECT count(*)::integer FROM vs_job_card_problems p
   WHERE p.job_card_id = p_job_card
     AND (p.approval = 'pending'
          OR (p.approval = 'approved' AND (p.spares_state <> 'in_hand' OR (p.outsourced AND p.outsource_returned_at IS NULL))));
$$;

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

-- ---------------------------------------------------------------------------------------------
-- Waiting reasons
-- ---------------------------------------------------------------------------------------------
CREATE TABLE "vs_waiting_reasons" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_waiting_reasons_name_check" CHECK (btrim(name) <> ''::text)
);
CREATE UNIQUE INDEX "vs_waiting_reasons_name_idx" ON "vs_waiting_reasons" ((lower(name)));
COMMENT ON TABLE "vs_waiting_reasons" IS 'Why an open job card is waiting, when it is not obvious from spares, vendor or customer decision (KAN-92).';
ALTER TABLE "vs_waiting_reasons" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Waiting reasons readable" ON "vs_waiting_reasons" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Waiting reasons managed" ON "vs_waiting_reasons" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
INSERT INTO vs_waiting_reasons (name, sort_order) VALUES
  ('Customer not reachable', 10),
  ('Waiting for the customer (vehicle, parts or payment)', 20),
  ('No technician free', 30),
  ('Bay or equipment busy', 40),
  ('Waiting for a test or trial', 50),
  ('Other', 90);

CREATE TABLE "vs_job_card_waits" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "reason_id" uuid NOT NULL,
  "note" text NULL,
  "started_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "ended_at" timestamptz NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_waits_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_waits_reason_id_fkey" FOREIGN KEY ("reason_id") REFERENCES "vs_waiting_reasons" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_waits_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_waits_ended_check" CHECK ((ended_at IS NULL) OR (ended_at >= started_at))
);
CREATE INDEX "vs_job_card_waits_card_idx" ON "vs_job_card_waits" ("job_card_id");
CREATE INDEX "vs_job_card_waits_reason_idx" ON "vs_job_card_waits" ("reason_id");
CREATE INDEX "vs_job_card_waits_created_by_idx" ON "vs_job_card_waits" ("created_by");
CREATE UNIQUE INDEX "vs_job_card_waits_open_idx" ON "vs_job_card_waits" ("job_card_id") WHERE (ended_at IS NULL);
COMMENT ON TABLE "vs_job_card_waits" IS 'Recorded waiting periods of open job cards; written only by vs_set_waiting_reason and ended when work starts or the card leaves Open.';
ALTER TABLE "vs_job_card_waits" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Waits readable" ON "vs_job_card_waits" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));

CREATE FUNCTION "vs_set_waiting_reason" ("p_job_card" uuid, "p_reason" uuid, "p_note" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to record why a job card is waiting';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'Only an open job card can be waiting'; END IF;
  IF p_reason IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vs_waiting_reasons WHERE id = p_reason AND active) THEN
    RAISE EXCEPTION 'Pick an active waiting reason';
  END IF;
  UPDATE vs_job_card_waits SET ended_at = timezone('utc', now()) WHERE job_card_id = p_job_card AND ended_at IS NULL;
  IF p_reason IS NOT NULL THEN
    INSERT INTO vs_job_card_waits (job_card_id, reason_id, note) VALUES (p_job_card, p_reason, NULLIF(btrim(p_note), ''));
  END IF;
END;
$$;

-- Work starting again, or the card leaving Open, ends the wait.
CREATE FUNCTION "vs_job_card_waits_end" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'vs_job_cards' THEN
    IF NEW.status <> 'open' AND OLD.status = 'open' THEN
      UPDATE vs_job_card_waits SET ended_at = timezone('utc', now()) WHERE job_card_id = NEW.id AND ended_at IS NULL;
    END IF;
  ELSE
    UPDATE vs_job_card_waits SET ended_at = GREATEST(started_at, NEW.started_at) WHERE job_card_id = NEW.job_card_id AND ended_at IS NULL;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER "vs_job_card_stage_logs_end_wait" AFTER INSERT ON "vs_job_card_stage_logs"
  FOR EACH ROW EXECUTE FUNCTION "vs_job_card_waits_end"();
CREATE TRIGGER "vs_job_cards_end_wait" AFTER UPDATE OF status ON "vs_job_cards"
  FOR EACH ROW EXECUTE FUNCTION "vs_job_card_waits_end"();

-- ---------------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION vs_job_card_not_ready(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_job_card_not_ready(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_set_waiting_reason(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_set_waiting_reason(uuid, uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_job_card_waits_end() FROM PUBLIC, anon, authenticated;
