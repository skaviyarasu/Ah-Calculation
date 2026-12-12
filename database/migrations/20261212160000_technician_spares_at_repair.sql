-- KAN-123: the technician picks spares at the time of the repair (electronics).
-- A service type can let its technicians fit spares from a price list during the work, without waiting.
-- The customer approves the repair and labour, optionally with a spares limit (incl. GST) on the job card;
-- a spare that would cross the limit is not added and raises an andon call for the advisor instead.

ALTER TABLE "vs_service_types"
  ADD COLUMN "spares_at_repair" boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN "vs_service_types"."spares_at_repair" IS 'Technicians pick spares from the price list during the repair; problems do not wait for a spares check (KAN-123).';
UPDATE "vs_service_types" SET "spares_at_repair" = true WHERE "code" = 'ES';

ALTER TABLE "vs_job_cards"
  ADD COLUMN "spares_limit" numeric(12,2) NULL,
  ADD CONSTRAINT "vs_job_cards_spares_limit_check" CHECK (spares_limit IS NULL OR spares_limit >= 0);
COMMENT ON COLUMN "vs_job_cards"."spares_limit" IS 'Spares the customer agreed to, in rupees incl. GST; null = no limit (KAN-123).';

-- The spares price list per service type and component.
CREATE TABLE "vs_component_spares" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "service_type_id" uuid NOT NULL,
  "unit_kind" text NULL,
  "description" text NOT NULL,
  "part_no" text NULL,
  "unit_price" numeric(14,2) NOT NULL DEFAULT 0,
  "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_component_spares_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_component_spares_description_check" CHECK (btrim(description) <> ''::text),
  CONSTRAINT "vs_component_spares_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric)),
  CONSTRAINT "vs_component_spares_unit_kind_check" CHECK ((unit_kind IS NULL) OR (unit_kind = ANY (ARRAY['battery_pack'::text, 'controller'::text, 'charger'::text, 'motor'::text, 'other'::text]))),
  CONSTRAINT "vs_component_spares_unit_price_check" CHECK (unit_price >= (0)::numeric)
);
CREATE INDEX "vs_component_spares_type_idx" ON "vs_component_spares" ("service_type_id", "unit_kind");
COMMENT ON TABLE "vs_component_spares" IS 'Spares price list per service type and component (unit kind; null = all); technicians pick from it during the repair (KAN-123).';
ALTER TABLE "vs_component_spares" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Component spares readable" ON "vs_component_spares" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text) OR vehicle_service_can('record_own_work'::text));
CREATE POLICY "Component spares managed" ON "vs_component_spares" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));

ALTER TABLE "vs_job_card_spares"
  ADD COLUMN "price_list_id" uuid NULL,
  ADD CONSTRAINT "vs_job_card_spares_price_list_id_fkey" FOREIGN KEY ("price_list_id") REFERENCES "vs_component_spares" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT;
COMMENT ON COLUMN "vs_job_card_spares"."price_list_id" IS 'Set when a technician fitted the spare from the price list during the repair (KAN-123).';
CREATE POLICY "Spares of own job cards readable" ON "vs_job_card_spares" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND vs_job_card_is_mine(job_card_id));

INSERT INTO vs_deviation_reasons (name, sort_order) VALUES ('Spares limit reached', 15) ON CONFLICT DO NOTHING;

-- Problems of a service type with spares at repair do not wait for a spares check.
CREATE OR REPLACE FUNCTION "vs_job_card_problems_default_analysis" () RETURNS trigger LANGUAGE plpgsql SET "search_path" = public AS $$
DECLARE
  none_needed boolean;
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
    IF NEW.spares_state = 'not_checked' THEN
      SELECT t.no_spares_needed INTO none_needed FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
      IF COALESCE(none_needed, false) THEN
        NEW.spares_state := 'in_hand';
      END IF;
    END IF;
  END IF;
  -- KAN-123: spares are picked during the repair, so there is nothing to check or order first.
  IF TG_OP = 'INSERT' AND NEW.spares_state = 'not_checked'
     AND EXISTS (SELECT 1 FROM vs_job_cards c JOIN vs_service_types st ON st.id = c.service_type_id
                  WHERE c.id = NEW.job_card_id AND st.spares_at_repair) THEN
    NEW.spares_state := 'in_hand';
  END IF;
  RETURN NEW;
END;
$$;

-- Open electronics problems still waiting for a spares check no longer wait.
UPDATE vs_job_card_problems p SET spares_state = 'in_hand'
  FROM vs_job_cards c JOIN vs_service_types st ON st.id = c.service_type_id
 WHERE p.job_card_id = c.id AND st.spares_at_repair AND c.status = 'open' AND p.status = 'open' AND p.spares_state = 'not_checked';

-- A technician fits a spare from the price list on their own approved, open problem.
CREATE FUNCTION "vs_add_my_spare" ("p_problem" uuid, "p_price_item" uuid, "p_quantity" integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  card vs_job_cards%ROWTYPE;
  prob vs_job_card_problems%ROWTYPE;
  item vs_component_spares%ROWTYPE;
  card_kind text;
  at_repair boolean;
  cost numeric;
  used numeric;
  reason uuid;
  spare_id uuid;
BEGIN
  IF NOT vehicle_service_can('record_own_work') THEN RAISE EXCEPTION 'You are not allowed to record spares'; END IF;
  IF p_quantity IS NULL OR p_quantity <= 0 THEN RAISE EXCEPTION 'Quantity must be at least 1'; END IF;

  SELECT jc.* INTO card FROM vs_job_cards jc JOIN vs_job_card_problems p ON p.job_card_id = jc.id
   WHERE p.id = p_problem FOR UPDATE OF jc;
  IF card.id IS NULL THEN RAISE EXCEPTION 'Problem not found'; END IF;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = p_problem;
  IF me IS NULL OR prob.technician_id IS DISTINCT FROM me THEN RAISE EXCEPTION 'This problem is not assigned to you'; END IF;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  IF card.phase IN ('inspection', 'quotation') THEN RAISE EXCEPTION 'Spares are fitted once the customer has approved the work'; END IF;
  IF prob.status <> 'open' THEN RAISE EXCEPTION 'This problem is already finished'; END IF;
  IF prob.approval <> 'approved' THEN RAISE EXCEPTION 'The customer has not approved this problem'; END IF;
  SELECT st.spares_at_repair INTO at_repair FROM vs_service_types st WHERE st.id = card.service_type_id;
  IF NOT COALESCE(at_repair, false) THEN RAISE EXCEPTION 'Spares for this service type are added by the service advisor'; END IF;

  SELECT kind INTO card_kind FROM vs_units WHERE id = card.unit_id;
  SELECT * INTO item FROM vs_component_spares WHERE id = p_price_item;
  IF item.id IS NULL OR NOT item.active OR item.service_type_id <> card.service_type_id
     OR (item.unit_kind IS NOT NULL AND item.unit_kind IS DISTINCT FROM card_kind) THEN
    RAISE EXCEPTION 'This spare is not on the price list for this unit';
  END IF;

  cost := round(item.unit_price * p_quantity * (1 + item.gst_pct / 100), 2);
  SELECT COALESCE(sum(round(s.amount * (1 + s.gst_pct / 100), 2)), 0) INTO used FROM vs_job_card_spares s WHERE s.job_card_id = card.id;

  IF card.spares_limit IS NOT NULL AND used + cost > card.spares_limit THEN
    -- Stop and call: the advisor asks the customer before the limit is crossed (one open call per job card).
    SELECT id INTO reason FROM vs_deviation_reasons WHERE lower(name) = 'spares limit reached';
    IF reason IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM vs_andon_calls a WHERE a.job_card_id = card.id AND a.reason_id = reason AND a.resolved_at IS NULL) THEN
      INSERT INTO vs_andon_calls (job_card_id, problem_id, reason_id, note)
      VALUES (card.id, p_problem, reason,
              format('Needs %s x %s (Rs %s incl. GST). Spares so far Rs %s of the Rs %s limit: ask the customer.',
                     p_quantity, item.description, cost, used, card.spares_limit));
    END IF;
    RETURN jsonb_build_object('added', false, 'limit', card.spares_limit, 'used', used, 'needed', cost, 'andon', reason IS NOT NULL);
  END IF;

  INSERT INTO vs_job_card_spares (job_card_id, problem_id, description, part_no, quantity, unit_price, gst_pct, entered_by, price_list_id)
  VALUES (card.id, p_problem, item.description, item.part_no, p_quantity, item.unit_price, item.gst_pct, auth.uid(), item.id)
  RETURNING id INTO spare_id;
  RETURN jsonb_build_object('added', true, 'id', spare_id, 'limit', card.spares_limit, 'used', used + cost, 'needed', cost, 'andon', false);
END;
$$;
COMMENT ON FUNCTION "vs_add_my_spare" IS 'A technician fits a spare from the price list on their own approved open problem; over the job card spares limit it adds nothing and raises an andon call (KAN-123).';

-- A technician takes back a spare they added by mistake, while the problem is still open.
CREATE FUNCTION "vs_remove_my_spare" ("p_spare" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  me uuid := vs_my_technician_id();
  spare vs_job_card_spares%ROWTYPE;
  prob vs_job_card_problems%ROWTYPE;
  card_status text;
BEGIN
  IF NOT vehicle_service_can('record_own_work') THEN RAISE EXCEPTION 'You are not allowed to remove spares'; END IF;
  SELECT * INTO spare FROM vs_job_card_spares WHERE id = p_spare;
  IF spare.id IS NULL THEN RAISE EXCEPTION 'Spare not found'; END IF;
  SELECT status INTO card_status FROM vs_job_cards WHERE id = spare.job_card_id FOR UPDATE;
  SELECT * INTO prob FROM vs_job_card_problems WHERE id = spare.problem_id;
  IF spare.price_list_id IS NULL OR spare.entered_by IS DISTINCT FROM auth.uid()
     OR me IS NULL OR prob.technician_id IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'You can remove only spares you fitted on your own problem';
  END IF;
  IF card_status <> 'open' OR prob.status <> 'open' THEN RAISE EXCEPTION 'The problem is finished; ask the service advisor'; END IF;
  DELETE FROM vs_job_card_spares WHERE id = p_spare;
END;
$$;
COMMENT ON FUNCTION "vs_remove_my_spare" IS 'A technician removes a price-list spare they fitted, while their problem is open (KAN-123).';

-- Quote vs actual: price-list spares fitted at repair are not part of the quote.
CREATE OR REPLACE FUNCTION "vs_job_card_deviation_candidates" ("p_job_card" uuid) RETURNS TABLE ("kind" text, "stage_id" uuid, "problem_id" uuid, "phase" text, "planned_minutes" numeric, "actual_minutes" numeric, "planned_amount" numeric, "actual_amount" numeric) LANGUAGE sql STABLE SECURITY DEFINER SET "search_path" = public AS $$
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
      -- KAN-123: spares the technician fitted from the price list are covered by the spares limit, not the quote.
      SELECT s.problem_id, round(s.amount * (1 + s.gst_pct / 100), 2) AS amount FROM vs_job_card_spares s WHERE s.job_card_id = p_job_card AND s.price_list_id IS NULL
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

-- Signed-in users only (Atlas does not track GRANT / REVOKE here).
REVOKE ALL ON FUNCTION vs_add_my_spare(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_add_my_spare(uuid, uuid, integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION vs_remove_my_spare(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_remove_my_spare(uuid) TO authenticated, service_role;
