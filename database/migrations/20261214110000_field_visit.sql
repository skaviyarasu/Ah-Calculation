-- KAN-127: field service visit, before and around the visit (part 1 of 3; KAN-128 = on-site quotation, KAN-129 = field check and handover).
-- A field service card has the site address and contact. The field technician (the card's inspection technician)
-- keeps a carry list of tools and spares and ticks each one as packed. A fixed travel fee (the service type's
-- "Field visit charge" problem type, labour charge = fee) is added to every field service card, like the general
-- service package. When the problem is not solved on site the vehicle is picked up on the same job card; the
-- customer can sign for it on the phone. Signatures are kept in vs_signatures for KAN-128 and KAN-129 as well.

-- The travel fee, as a problem type (at most one per service type).
ALTER TABLE "vs_problem_types" ADD COLUMN "is_field_fee" boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT "vs_problem_types_auto_kind_check" CHECK (NOT (is_package AND is_field_fee));
CREATE UNIQUE INDEX "vs_problem_types_field_fee_idx" ON "vs_problem_types" ("service_type_id") WHERE is_field_fee;
COMMENT ON COLUMN "vs_problem_types"."is_field_fee" IS 'The field visit charge of its service type (at most one): added to every field service job card; its labour charge is the travel fee (KAN-127).';

-- Site, and the pick-up when the problem is not solved on site.
ALTER TABLE "vs_job_cards"
  ADD COLUMN "site_address" text NULL,
  ADD COLUMN "site_contact" text NULL,
  ADD COLUMN "picked_up_at" timestamptz NULL,
  ADD COLUMN "picked_up_by" uuid NULL,
  ADD COLUMN "pick_up_reason" text NULL,
  ADD CONSTRAINT "vs_job_cards_picked_up_by_fkey" FOREIGN KEY ("picked_up_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  ADD CONSTRAINT "vs_job_cards_site_address_check" CHECK ((site_address IS NULL) OR (btrim(site_address) <> ''::text)),
  ADD CONSTRAINT "vs_job_cards_pick_up_check" CHECK ((picked_up_at IS NULL) OR ((visit_kind = 'field'::text) AND (pick_up_reason IS NOT NULL) AND (btrim(pick_up_reason) <> ''::text)));
COMMENT ON COLUMN "vs_job_cards"."site_address" IS 'Field service: where the vehicle is; required when the card is a field service (KAN-127).';
COMMENT ON COLUMN "vs_job_cards"."site_contact" IS 'Field service: who to call at the site (name and phone), shown to the field technician (KAN-127).';
COMMENT ON COLUMN "vs_job_cards"."picked_up_at" IS 'Field service not solved on site: when the vehicle was picked up to the shop (vs_pick_up_vehicle); shop rules apply after it (KAN-127).';
COMMENT ON COLUMN "vs_job_cards"."pick_up_reason" IS 'Why the vehicle was picked up (what could not be done on site).';

-- Customer signatures drawn on the phone.
CREATE TABLE "vs_signatures" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "purpose" text NOT NULL,
  "signer_name" text NOT NULL,
  "image" text NOT NULL,
  "signed_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "recorded_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_signatures_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_signatures_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_signatures_purpose_check" CHECK (purpose = ANY (ARRAY['pick_up'::text, 'quotation_approval'::text, 'field_check'::text, 'handover'::text])),
  CONSTRAINT "vs_signatures_signer_name_check" CHECK (btrim(signer_name) <> ''::text),
  CONSTRAINT "vs_signatures_image_check" CHECK ((image ~~ 'data:image/png;base64,%'::text) AND (length(image) <= 300000))
);
CREATE INDEX "vs_signatures_job_card_idx" ON "vs_signatures" ("job_card_id", "purpose");
CREATE INDEX "vs_signatures_recorded_by_idx" ON "vs_signatures" ("recorded_by");
COMMENT ON TABLE "vs_signatures" IS 'Customer signatures drawn on the phone (PNG data URL), with the name and time: pick-up (KAN-127), quotation approval (KAN-128), field check and handover (KAN-129). Written only by the vs_ functions; never changed.';
ALTER TABLE "vs_signatures" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signatures readable" ON "vs_signatures" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Signatures of own job cards readable" ON "vs_signatures" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND vs_job_card_is_mine(job_card_id));

-- The field technician's carry list.
CREATE TABLE "vs_job_card_carry_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "label" text NOT NULL,
  "quantity" integer NOT NULL DEFAULT 1,
  "packed_at" timestamptz NULL,
  "packed_by" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "created_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_carry_items_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_carry_items_packed_by_fkey" FOREIGN KEY ("packed_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_carry_items_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_carry_items_label_check" CHECK (btrim(label) <> ''::text),
  CONSTRAINT "vs_job_card_carry_items_quantity_check" CHECK (quantity > 0)
);
CREATE INDEX "vs_job_card_carry_items_job_card_idx" ON "vs_job_card_carry_items" ("job_card_id", "created_at");
CREATE INDEX "vs_job_card_carry_items_packed_by_idx" ON "vs_job_card_carry_items" ("packed_by");
CREATE INDEX "vs_job_card_carry_items_created_by_idx" ON "vs_job_card_carry_items" ("created_by");
COMMENT ON TABLE "vs_job_card_carry_items" IS 'Field service: tools and spares the field technician takes to the site, ticked as packed (KAN-127). Changed only with the vs_ carry item functions.';
ALTER TABLE "vs_job_card_carry_items" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Carry items readable" ON "vs_job_card_carry_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Carry items of own job cards readable" ON "vs_job_card_carry_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('record_own_work'::text) AND vs_job_card_is_mine(job_card_id));

-- Vehicle service gets a field visit charge (the admin sets the fee).
INSERT INTO "vs_problem_types" ("service_type_id", "name", "description", "no_spares_needed", "is_field_fee")
SELECT t."id", 'Field visit charge', 'Travel to the customer''s place for a field service', true, true
  FROM "vs_service_types" t
 WHERE t."code" = 'VS'
   AND NOT EXISTS (SELECT 1 FROM "vs_problem_types" p WHERE p."service_type_id" = t."id" AND lower(p."name") = 'field visit charge');
UPDATE "vs_problem_types" p SET "is_field_fee" = true
  FROM "vs_service_types" t
 WHERE t."id" = p."service_type_id" AND t."code" = 'VS' AND lower(p."name") = 'field visit charge' AND NOT p."is_package"
   AND NOT EXISTS (SELECT 1 FROM "vs_problem_types" o WHERE o."service_type_id" = t."id" AND o."is_field_fee");

-- A field service card needs the site address.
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
  -- KAN-127: the field technician needs to know where to go.
  IF NEW.visit_kind = 'field' AND NEW.site_address IS NULL THEN
    RAISE EXCEPTION 'Enter the site address for the field service';
  END IF;
  -- Number per service type and year: VS-2026-0001, ES-2026-0001, ...
  yr := extract(year FROM timezone('utc', now()))::INTEGER;
  INSERT INTO vs_service_type_counters (service_type_id, year, last_no) VALUES (st.id, yr, 1)
  ON CONFLICT (service_type_id, year) DO UPDATE SET last_no = vs_service_type_counters.last_no + 1
  RETURNING last_no INTO n;
  NEW.job_card_no := st.code || '-' || yr || '-' || lpad(n::TEXT, greatest(4, length(n::TEXT)), '0');
  NEW.status := 'open';
  NEW.phase := st.phases[1];
  NEW.picked_up_at := NULL; NEW.picked_up_by := NULL; NEW.pick_up_reason := NULL;
  RETURN NEW;
END;
$$;

-- The pick-up is recorded only with vs_pick_up_vehicle; a field card keeps its site address.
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
    IF NEW.picked_up_at IS DISTINCT FROM OLD.picked_up_at OR NEW.picked_up_by IS DISTINCT FROM OLD.picked_up_by
       OR NEW.pick_up_reason IS DISTINCT FROM OLD.pick_up_reason THEN
      RAISE EXCEPTION 'Use "Pick up vehicle" to record the pick-up';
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
  IF NEW.visit_kind = 'field' AND NEW.site_address IS NULL AND OLD.site_address IS NOT NULL THEN
    RAISE EXCEPTION 'A field service needs the site address';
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

-- New job cards: checks for the visit kind; the package on a general service, the travel fee on a field service.
CREATE OR REPLACE FUNCTION "vs_job_cards_add_general_checks" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO vs_job_card_checks (job_card_id, checklist_item_id, label, sort_order, action_label)
  SELECT NEW.id, i.id, i.label, i.sort_order, i.action_label
  FROM vs_checklist_items i
  WHERE i.problem_type_id IS NULL AND i.service_type_id = NEW.service_type_id AND i.active
    AND (i.unit_kind IS NULL OR i.unit_kind = (SELECT u.kind FROM vs_units u WHERE u.id = NEW.unit_id))
    AND (i.visit_kinds IS NULL OR NEW.visit_kind = ANY (i.visit_kinds));
  -- KAN-126: a general service gets its package as its first problem. KAN-127: a field service gets the field visit charge.
  IF NEW.visit_kind IN ('general', 'field') THEN
    INSERT INTO vs_job_card_problems (job_card_id, description, source, problem_type_id, sort_order)
    SELECT NEW.id, t.name, 'customer', t.id, 0
      FROM vs_problem_types t
     WHERE t.service_type_id = NEW.service_type_id AND t.active
       AND ((NEW.visit_kind = 'general' AND t.is_package) OR (NEW.visit_kind = 'field' AND t.is_field_fee));
  END IF;
  RETURN NEW;
END;
$$;

-- The package and the travel fee repeat by design: never a comeback.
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
  -- KAN-126 / KAN-127: the general service package and the field visit charge repeat by design; never a comeback.
  IF NEW.problem_type_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vs_problem_types t WHERE t.id = NEW.problem_type_id AND (t.is_package OR t.is_field_fee)) THEN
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

-- Changing the visit kind also moves the travel fee; a field card needs its site address; a picked-up vehicle stays a field visit.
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
  IF card.picked_up_at IS NOT NULL THEN
    RAISE EXCEPTION 'The vehicle was picked up from a field visit; the visit kind stays Field service';
  END IF;
  IF p_kind = 'field' AND card.site_address IS NULL THEN
    RAISE EXCEPTION 'Enter the site address first, then change to Field service';
  END IF;

  -- Leaving a general service or a field service: its package or travel fee goes, unless work or charges are recorded on it.
  IF card.visit_kind IN ('general', 'field') THEN
    IF EXISTS (SELECT 1 FROM vs_job_card_problems p JOIN vs_problem_types t ON t.id = p.problem_type_id
                WHERE p.job_card_id = card.id AND (t.is_package OR t.is_field_fee)
                  AND (EXISTS (SELECT 1 FROM vs_job_card_stage_logs l WHERE l.problem_id = p.id)
                       OR EXISTS (SELECT 1 FROM vs_job_card_labour b WHERE b.problem_id = p.id)
                       OR EXISTS (SELECT 1 FROM vs_job_card_spares s WHERE s.problem_id = p.id))) THEN
      RAISE EXCEPTION 'Work or charges are recorded on the %; remove them first',
        CASE WHEN card.visit_kind = 'general' THEN 'general service package' ELSE 'field visit charge' END;
    END IF;
    DELETE FROM vs_job_card_problems p USING vs_problem_types t
     WHERE p.job_card_id = card.id AND t.id = p.problem_type_id AND (t.is_package OR t.is_field_fee);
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

  IF p_kind IN ('general', 'field') THEN
    INSERT INTO vs_job_card_problems (job_card_id, description, source, problem_type_id, sort_order)
    SELECT card.id, t.name, 'customer', t.id, 0
      FROM vs_problem_types t
     WHERE t.service_type_id = card.service_type_id AND t.active
       AND ((p_kind = 'general' AND t.is_package) OR (p_kind = 'field' AND t.is_field_fee))
       AND NOT EXISTS (SELECT 1 FROM vs_job_card_problems p WHERE p.job_card_id = card.id AND p.problem_type_id = t.id);
  END IF;

  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET visit_kind = p_kind WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
COMMENT ON FUNCTION "vs_set_visit_kind" IS 'The service advisor changes the visit kind during inspection: unanswered general checks follow it, answered ones stay; the general service package or the field visit charge is added or removed (KAN-126, KAN-127).';

-- Who may work on a field card: the service advisor, or the field technician (the card's inspection technician or a technician on it).
CREATE FUNCTION "vs_field_card_for_me" ("p_job_card" uuid) RETURNS "vs_job_cards" LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE;
BEGIN
  SELECT * INTO card FROM vs_job_cards WHERE id = p_job_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job card not found'; END IF;
  IF NOT (vehicle_service_can('manage_job_cards') OR (vehicle_service_can('record_own_work') AND vs_job_card_is_mine(card.id))) THEN
    RAISE EXCEPTION 'This field visit is not assigned to you';
  END IF;
  IF card.visit_kind IS DISTINCT FROM 'field' THEN RAISE EXCEPTION 'This job card is not a field service'; END IF;
  IF card.status <> 'open' THEN RAISE EXCEPTION 'The job card is not open'; END IF;
  RETURN card;
END;
$$;
COMMENT ON FUNCTION "vs_field_card_for_me" IS 'Locks and returns an open field service job card the signed-in advisor or field technician may work on; raises otherwise (KAN-127).';
REVOKE ALL ON FUNCTION vs_field_card_for_me(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION vs_field_card_for_me(uuid) TO service_role;

CREATE FUNCTION "vs_add_carry_item" ("p_job_card" uuid, "p_label" text, "p_quantity" integer) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE := vs_field_card_for_me(p_job_card);
  item_id uuid;
BEGIN
  IF card.picked_up_at IS NOT NULL THEN RAISE EXCEPTION 'The vehicle was picked up; the carry list is closed'; END IF;
  IF p_label IS NULL OR btrim(p_label) = '' THEN RAISE EXCEPTION 'Say what to carry'; END IF;
  IF p_quantity IS NULL OR p_quantity <= 0 THEN RAISE EXCEPTION 'Quantity must be at least 1'; END IF;
  INSERT INTO vs_job_card_carry_items (job_card_id, label, quantity) VALUES (card.id, btrim(p_label), p_quantity)
  RETURNING id INTO item_id;
  RETURN item_id;
END;
$$;
COMMENT ON FUNCTION "vs_add_carry_item" IS 'Adds a tool or spare to a field service carry list (advisor or field technician; KAN-127).';
REVOKE ALL ON FUNCTION vs_add_carry_item(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_add_carry_item(uuid, text, integer) TO authenticated, service_role;

CREATE FUNCTION "vs_set_carry_item_packed" ("p_item" uuid, "p_packed" boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  item vs_job_card_carry_items%ROWTYPE;
  card vs_job_cards%ROWTYPE;
BEGIN
  SELECT * INTO item FROM vs_job_card_carry_items WHERE id = p_item;
  IF NOT FOUND THEN RAISE EXCEPTION 'Carry list item not found'; END IF;
  card := vs_field_card_for_me(item.job_card_id);
  IF card.picked_up_at IS NOT NULL THEN RAISE EXCEPTION 'The vehicle was picked up; the carry list is closed'; END IF;
  UPDATE vs_job_card_carry_items
     SET packed_at = CASE WHEN p_packed THEN COALESCE(packed_at, timezone('utc', now())) END,
         packed_by = CASE WHEN p_packed THEN COALESCE(packed_by, auth.uid()) END
   WHERE id = item.id;
END;
$$;
COMMENT ON FUNCTION "vs_set_carry_item_packed" IS 'Ticks (or unticks) a carry list item as packed (advisor or field technician; KAN-127).';
REVOKE ALL ON FUNCTION vs_set_carry_item_packed(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_set_carry_item_packed(uuid, boolean) TO authenticated, service_role;

CREATE FUNCTION "vs_remove_carry_item" ("p_item" uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  item vs_job_card_carry_items%ROWTYPE;
  card vs_job_cards%ROWTYPE;
BEGIN
  SELECT * INTO item FROM vs_job_card_carry_items WHERE id = p_item;
  IF NOT FOUND THEN RAISE EXCEPTION 'Carry list item not found'; END IF;
  card := vs_field_card_for_me(item.job_card_id);
  IF card.picked_up_at IS NOT NULL THEN RAISE EXCEPTION 'The vehicle was picked up; the carry list is closed'; END IF;
  DELETE FROM vs_job_card_carry_items WHERE id = item.id;
END;
$$;
COMMENT ON FUNCTION "vs_remove_carry_item" IS 'Removes an item from a field service carry list (advisor or field technician; KAN-127).';
REVOKE ALL ON FUNCTION vs_remove_carry_item(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_remove_carry_item(uuid) TO authenticated, service_role;

CREATE FUNCTION "vs_pick_up_vehicle" ("p_job_card" uuid, "p_reason" text, "p_signer_name" text, "p_signature" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  card vs_job_cards%ROWTYPE := vs_field_card_for_me(p_job_card);
BEGIN
  IF card.picked_up_at IS NOT NULL THEN RAISE EXCEPTION 'The vehicle was already picked up'; END IF;
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN RAISE EXCEPTION 'Say why the vehicle is picked up (what could not be done on site)'; END IF;
  IF (p_signature IS NULL) <> (p_signer_name IS NULL OR btrim(p_signer_name) = '') THEN
    RAISE EXCEPTION 'A signature needs the name of the person who signed';
  END IF;
  IF p_signature IS NOT NULL THEN
    INSERT INTO vs_signatures (job_card_id, purpose, signer_name, image)
    VALUES (card.id, 'pick_up', btrim(p_signer_name), p_signature);
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET picked_up_at = timezone('utc', now()), picked_up_by = auth.uid(), pick_up_reason = btrim(p_reason)
   WHERE id = card.id;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;
COMMENT ON FUNCTION "vs_pick_up_vehicle" IS 'Field service not solved on site: records that the vehicle is picked up to the shop on the same job card, with the reason and, if the customer is there, their signature (KAN-127).';
REVOKE ALL ON FUNCTION vs_pick_up_vehicle(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_pick_up_vehicle(uuid, text, text, text) TO authenticated, service_role;

-- My work: the carry list of my field cards (the site address and contact come with the card).
CREATE OR REPLACE FUNCTION "vs_my_board" () RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  IF NOT vehicle_service_can('record_own_work') THEN
    RAISE EXCEPTION 'You are not allowed to record work';
  END IF;
  IF vs_my_technician_id() IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'card', (to_jsonb(c) - 'customer_phone' - 'customer_contact_id')
              || jsonb_build_object(
                   'customer_name', '',
                   'customer_phone', NULL,
                   'vehicle', (SELECT to_jsonb(v) FROM vs_vehicles v WHERE v.id = c.vehicle_id),
                   'unit', (SELECT to_jsonb(u) FROM vs_units u WHERE u.id = c.unit_id)),
      'stageLogs', COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.started_at) FROM vs_job_card_stage_logs s WHERE s.job_card_id = c.id), '[]'::jsonb),
      'problems', COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.sort_order, p.created_at) FROM vs_job_card_problems p WHERE p.job_card_id = c.id), '[]'::jsonb),
      'phaseEntry', (SELECT to_jsonb(l) FROM vs_job_card_phase_log l WHERE l.job_card_id = c.id AND l.left_at IS NULL LIMIT 1),
      'unexplainedDeviations', (SELECT count(*) FROM vs_job_card_deviations d WHERE d.job_card_id = c.id AND d.reason_id IS NULL),
      'openCalls', COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.raised_at) FROM vs_andon_calls a WHERE a.job_card_id = c.id AND a.resolved_at IS NULL), '[]'::jsonb),
      'lastRevisionAt', (SELECT max(r.revised_at) FROM vs_job_card_delivery_revisions r WHERE r.job_card_id = c.id),
      'lastAndonAt', (SELECT max(a.raised_at) FROM vs_andon_calls a WHERE a.job_card_id = c.id),
      'contacts', '[]'::jsonb,
      'wait', (SELECT to_jsonb(w) FROM vs_job_card_waits w WHERE w.job_card_id = c.id AND w.ended_at IS NULL LIMIT 1),
      'carryItems', COALESCE((SELECT jsonb_agg(to_jsonb(ci) ORDER BY ci.created_at) FROM vs_job_card_carry_items ci WHERE ci.job_card_id = c.id), '[]'::jsonb)
    ) ORDER BY c.received_at)
      FROM vs_job_cards c
     WHERE (c.status = 'open' OR (c.status = 'completed' AND c.delivered_at IS NULL))
       AND vs_job_card_is_mine(c.id)
  ), '[]'::jsonb);
END;
$$;
COMMENT ON FUNCTION "vs_my_board" IS 'My work: the signed-in technician''s open job cards with their stages, problems, andon calls and field carry list, without customer name or phone; a field card keeps its site address and site contact (KAN-121, KAN-127).';
