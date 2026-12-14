-- KAN-126: vehicle service visit kinds: General service (fixed-price package), Problem attending only, Field service.
-- One service type (VS numbering, reports and comebacks stay together) with a visit kind on each job card.
-- General checklist items say which visit kinds they are for (null = every visit). A general service gets the
-- service type's package problem type (labour charge = package price) as a problem, so it is quoted, approved,
-- timed and quality-checked like any work. The visit kind changes only in Inspection, with vs_set_visit_kind.

ALTER TABLE "vs_service_types" ADD COLUMN "uses_visit_kinds" boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN "vs_service_types"."uses_visit_kinds" IS 'Job cards of this type have a visit kind: general service, problem attending only or field service (KAN-126).';

ALTER TABLE "vs_problem_types" ADD COLUMN "is_package" boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "vs_problem_types_package_idx" ON "vs_problem_types" ("service_type_id") WHERE is_package;
COMMENT ON COLUMN "vs_problem_types"."is_package" IS 'The general service package of its service type (at most one): added to every general service job card; its labour charge is the package price (KAN-126).';

ALTER TABLE "vs_job_cards"
  ADD COLUMN "visit_kind" text NULL,
  ADD CONSTRAINT "vs_job_cards_visit_kind_check" CHECK ((visit_kind IS NULL) OR (visit_kind = ANY (ARRAY['general'::text, 'problem'::text, 'field'::text])));
COMMENT ON COLUMN "vs_job_cards"."visit_kind" IS 'general = general service package, problem = problem attending only, field = field service; set when the service type uses visit kinds, changed only with vs_set_visit_kind (KAN-126).';

ALTER TABLE "vs_checklist_items"
  ADD COLUMN "visit_kinds" text[] NULL,
  ADD CONSTRAINT "vs_checklist_items_visit_kinds_check" CHECK ((visit_kinds IS NULL) OR ((problem_type_id IS NULL) AND (cardinality(visit_kinds) > 0) AND (visit_kinds <@ ARRAY['general'::text, 'problem'::text, 'field'::text])));
COMMENT ON COLUMN "vs_checklist_items"."visit_kinds" IS 'General checklist only: the visit kinds the check is for (general, problem, field); null = every visit (KAN-126).';

-- Vehicle service uses visit kinds, with a package problem type (the admin sets its price and standard time).
UPDATE "vs_service_types" SET "uses_visit_kinds" = true WHERE "code" = 'VS';
INSERT INTO "vs_problem_types" ("service_type_id", "name", "description", "no_spares_needed", "is_package")
SELECT t.id, 'General service package', 'Water wash, general check-up and covered maintenance (e.g. brake cleaning). Parts and problems found are quoted separately.', true, true
  FROM "vs_service_types" t
 WHERE t.code = 'VS'
   AND NOT EXISTS (SELECT 1 FROM "vs_problem_types" p WHERE p.service_type_id = t.id AND lower(p.name) = 'general service package');
UPDATE "vs_problem_types" p SET "is_package" = true
  FROM "vs_service_types" t
 WHERE t.id = p.service_type_id AND t.code = 'VS' AND lower(p.name) = 'general service package'
   AND NOT EXISTS (SELECT 1 FROM "vs_problem_types" q WHERE q.service_type_id = t.id AND q.is_package);

-- A visit kind is required on new job cards of such a type.
CREATE OR REPLACE FUNCTION "vs_job_cards_before_insert" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  st vs_service_types%ROWTYPE;
  yr INTEGER;
  n INTEGER;
BEGIN
  SELECT * INTO st FROM vs_service_types WHERE id = NEW.service_type_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pick the service type of the job card'; END IF;
  IF NOT st.active THEN RAISE EXCEPTION '% is not in use', st.name; END IF;
  IF st.needs_vehicle AND NEW.vehicle_id IS NULL THEN RAISE EXCEPTION 'Pick or add the vehicle'; END IF;
  IF st.needs_serial AND NEW.unit_id IS NULL THEN RAISE EXCEPTION 'Pick or add the unit (sticker tag)'; END IF;
  -- KAN-126: general service / problem attending only / field service.
  IF st.uses_visit_kinds AND NEW.visit_kind IS NULL THEN
    RAISE EXCEPTION 'Choose the visit kind: General service, Problem attending only or Field service';
  END IF;
  IF NOT st.uses_visit_kinds AND NEW.visit_kind IS NOT NULL THEN
    RAISE EXCEPTION '% job cards have no visit kind', st.name;
  END IF;
  -- Number per service type and year: VS-2026-0001, ES-2026-0001, ...
  yr := extract(year FROM timezone('utc', now()))::INTEGER;
  INSERT INTO vs_service_type_counters (service_type_id, year, last_no) VALUES (st.id, yr, 1)
  ON CONFLICT (service_type_id, year) DO UPDATE SET last_no = vs_service_type_counters.last_no + 1
  RETURNING last_no INTO n;
  NEW.job_card_no := st.code || '-' || yr || '-' || lpad(n::TEXT, greatest(4, length(n::TEXT)), '0');
  NEW.status := 'open';
  NEW.phase := st.phases[1];
  RETURN NEW;
END;
$$;

-- The visit kind changes only with vs_set_visit_kind.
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
    IF NEW.visit_kind IS DISTINCT FROM OLD.visit_kind THEN
      RAISE EXCEPTION 'Use "Change visit kind" on the job card (it also updates the checklist)';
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

-- New job cards: checks for the visit kind, and the package on a general service.
CREATE OR REPLACE FUNCTION "vs_job_cards_add_general_checks" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO vs_job_card_checks (job_card_id, checklist_item_id, label, sort_order, action_label)
  SELECT NEW.id, i.id, i.label, i.sort_order, i.action_label
  FROM vs_checklist_items i
  WHERE i.problem_type_id IS NULL AND i.service_type_id = NEW.service_type_id AND i.active
    AND (i.unit_kind IS NULL OR i.unit_kind = (SELECT u.kind FROM vs_units u WHERE u.id = NEW.unit_id))
    AND (i.visit_kinds IS NULL OR NEW.visit_kind = ANY (i.visit_kinds));
  -- KAN-126: a general service gets its package (the service type's package problem type) as its first problem.
  IF NEW.visit_kind = 'general' THEN
    INSERT INTO vs_job_card_problems (job_card_id, description, source, problem_type_id, sort_order)
    SELECT NEW.id, t.name, 'customer', t.id, 0
      FROM vs_problem_types t
     WHERE t.service_type_id = NEW.service_type_id AND t.is_package AND t.active;
  END IF;
  RETURN NEW;
END;
$$;

-- The package repeats on every general service: never a comeback.
CREATE OR REPLACE FUNCTION "vs_job_card_problems_comeback" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  window_days integer;
  match uuid;
BEGIN
  IF current_setting('vehicle_service.comeback', true) = 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.comeback_of_problem_id := NULL; NEW.comeback_state := NULL; NEW.comeback_note := NULL;
    NEW.comeback_decided_at := NULL; NEW.comeback_decided_by := NULL;
  ELSIF NEW.comeback_of_problem_id IS DISTINCT FROM OLD.comeback_of_problem_id OR NEW.comeback_state IS DISTINCT FROM OLD.comeback_state
     OR NEW.comeback_note IS DISTINCT FROM OLD.comeback_note OR NEW.comeback_decided_at IS DISTINCT FROM OLD.comeback_decided_at
     OR NEW.comeback_decided_by IS DISTINCT FROM OLD.comeback_decided_by THEN
    RAISE EXCEPTION 'Confirm or dismiss a comeback with vs_decide_comeback';
  END IF;
  -- Decided comebacks stay as they are; otherwise (re)match on insert or a type change.
  IF NEW.comeback_state IN ('confirmed', 'dismissed') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.problem_type_id IS NOT DISTINCT FROM OLD.problem_type_id THEN RETURN NEW; END IF;
  match := NULL;
  -- KAN-126: the general service package repeats by design; it is never a comeback.
  IF NEW.problem_type_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vs_problem_types t WHERE t.id = NEW.problem_type_id AND t.is_package) THEN
    SELECT * INTO card FROM vs_job_cards WHERE id = NEW.job_card_id;
    SELECT t.comeback_days INTO window_days FROM vs_service_types t WHERE t.id = card.service_type_id;
    IF card.vehicle_id IS NOT NULL OR card.unit_id IS NOT NULL THEN
      SELECT p.id INTO match
        FROM vs_job_card_problems p JOIN vs_job_cards e ON e.id = p.job_card_id
       WHERE e.id <> card.id
         AND p.problem_type_id = NEW.problem_type_id
         AND p.approval = 'approved'
         AND e.delivered_at IS NOT NULL
         AND e.delivered_at <= card.received_at
         AND e.delivered_at >= card.received_at - make_interval(days => COALESCE(window_days, 30))
         AND ((card.vehicle_id IS NOT NULL AND e.vehicle_id = card.vehicle_id) OR (card.unit_id IS NOT NULL AND e.unit_id = card.unit_id))
       ORDER BY e.delivered_at DESC
       LIMIT 1;
    END IF;
  END IF;
  NEW.comeback_of_problem_id := match;
  NEW.comeback_state := CASE WHEN match IS NULL THEN NULL ELSE 'suggested' END;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "vs_set_visit_kind" ("p_job_card" uuid, "p_kind" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
  st vs_service_types%ROWTYPE;
  v_unit_kind text;
BEGIN
  IF NOT vehicle_service_can('manage_job_cards') THEN
    RAISE EXCEPTION 'You are not allowed to change job cards';
  END IF;
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  SELECT * INTO st FROM vs_service_types WHERE id = card.service_type_id;
  IF NOT st.uses_visit_kinds THEN RAISE EXCEPTION '% job cards have no visit kind', st.name; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('general', 'problem', 'field') THEN
    RAISE EXCEPTION 'Choose General service, Problem attending only or Field service';
  END IF;
  IF card.status <> 'open' OR card.phase <> 'inspection' THEN
    RAISE EXCEPTION 'The visit kind can only change while the job card is in Inspection';
  END IF;
  IF card.visit_kind IS NOT DISTINCT FROM p_kind THEN RETURN; END IF;

  -- Leaving a general service: its package goes, unless work or charges are recorded on it.
  IF card.visit_kind = 'general' THEN
    IF EXISTS (SELECT 1 FROM vs_job_card_problems p JOIN vs_problem_types t ON t.id = p.problem_type_id
                WHERE p.job_card_id = card.id AND t.is_package
                  AND (EXISTS (SELECT 1 FROM vs_job_card_stage_logs l WHERE l.problem_id = p.id)
                       OR EXISTS (SELECT 1 FROM vs_job_card_labour b WHERE b.problem_id = p.id)
                       OR EXISTS (SELECT 1 FROM vs_job_card_spares s WHERE s.problem_id = p.id))) THEN
      RAISE EXCEPTION 'Work or charges are recorded on the general service package; remove them first';
    END IF;
    DELETE FROM vs_job_card_problems p USING vs_problem_types t
     WHERE p.job_card_id = card.id AND t.id = p.problem_type_id AND t.is_package;
  END IF;

  -- The general checklist follows the visit kind; answered checks stay.
  DELETE FROM vs_job_card_checks c USING vs_checklist_items i
   WHERE c.job_card_id = card.id AND c.problem_id IS NULL AND c.result IS NULL AND c.raised_problem_id IS NULL
     AND i.id = c.checklist_item_id AND i.visit_kinds IS NOT NULL AND NOT (p_kind = ANY (i.visit_kinds));
  SELECT u.kind INTO v_unit_kind FROM vs_units u WHERE u.id = card.unit_id;
  INSERT INTO vs_job_card_checks (job_card_id, checklist_item_id, label, sort_order, action_label)
  SELECT card.id, i.id, i.label, i.sort_order, i.action_label
    FROM vs_checklist_items i
   WHERE i.problem_type_id IS NULL AND i.service_type_id = card.service_type_id AND i.active
     AND (i.unit_kind IS NULL OR i.unit_kind = v_unit_kind)
     AND (i.visit_kinds IS NULL OR p_kind = ANY (i.visit_kinds))
     AND NOT EXISTS (SELECT 1 FROM vs_job_card_checks c WHERE c.job_card_id = card.id AND c.problem_id IS NULL AND c.checklist_item_id = i.id);

  IF p_kind = 'general' THEN
    INSERT INTO vs_job_card_problems (job_card_id, description, source, problem_type_id, sort_order)
    SELECT card.id, t.name, 'customer', t.id, 0
      FROM vs_problem_types t
     WHERE t.service_type_id = card.service_type_id AND t.is_package AND t.active
       AND NOT EXISTS (SELECT 1 FROM vs_job_card_problems p WHERE p.job_card_id = card.id AND p.problem_type_id = t.id);
  END IF;

  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET visit_kind = p_kind WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
COMMENT ON FUNCTION "vs_set_visit_kind" IS 'The service advisor changes the visit kind during inspection: unanswered general checks follow it, answered ones stay; the general service package is added or removed (KAN-126).';
REVOKE ALL ON FUNCTION vs_set_visit_kind(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_set_visit_kind(uuid, text) TO authenticated, service_role;
