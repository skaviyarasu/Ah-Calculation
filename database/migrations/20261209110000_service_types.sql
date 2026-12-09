-- KAN-84: service types. Vehicle, electronics and battery service job cards, each type with its
-- own stages, problem types, general checklist, technicians, number series and phases.
-- Existing rows (job cards, stages, problem types, general checklist, technicians) become
-- Vehicle service. Existing JC- job card numbers are kept; new cards are numbered per type.

-- create "vs_service_types" table
CREATE TABLE "vs_service_types" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "code" text NOT NULL,
  "phases" text[] NOT NULL DEFAULT ARRAY['inspection'::text, 'quotation'::text, 'planning'::text, 'scheduled'::text, 'in_service'::text],
  "needs_vehicle" boolean NOT NULL DEFAULT true,
  "needs_serial" boolean NOT NULL DEFAULT false,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_service_types_code_key" UNIQUE ("code"),
  CONSTRAINT "vs_service_types_code_check" CHECK ((code ~ '^[A-Z]{1,5}$'::text) AND (code <> 'JC'::text)),
  CONSTRAINT "vs_service_types_needs_check" CHECK (needs_vehicle OR needs_serial),
  CONSTRAINT "vs_service_types_phases_check" CHECK ((cardinality(phases) > 0) AND (phases <@ ARRAY['inspection'::text, 'quotation'::text, 'planning'::text, 'scheduled'::text, 'in_service'::text]))
);
-- create index "vs_service_types_name_idx" to table: "vs_service_types"
CREATE UNIQUE INDEX "vs_service_types_name_idx" ON "vs_service_types" ((lower(name)));
-- set comment to table: "vs_service_types"
COMMENT ON TABLE "vs_service_types" IS 'Kinds of job card (vehicle / electronics / battery service): number prefix, phases used, what identifies the item.';
-- enable row-level security for "vs_service_types" table
ALTER TABLE "vs_service_types" ENABLE ROW LEVEL SECURITY;

-- create "vs_service_type_counters" table
CREATE TABLE "vs_service_type_counters" (
  "service_type_id" uuid NOT NULL,
  "year" integer NOT NULL,
  "last_no" integer NOT NULL DEFAULT 0,
  PRIMARY KEY ("service_type_id", "year"),
  CONSTRAINT "vs_service_type_counters_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- set comment to table: "vs_service_type_counters"
COMMENT ON TABLE "vs_service_type_counters" IS 'Last job card number per service type and year; written only by vs_job_cards_before_insert (no policies).';
-- enable row-level security for "vs_service_type_counters" table
ALTER TABLE "vs_service_type_counters" ENABLE ROW LEVEL SECURITY;

-- create "vs_technician_service_types" table
CREATE TABLE "vs_technician_service_types" (
  "technician_id" uuid NOT NULL,
  "service_type_id" uuid NOT NULL,
  PRIMARY KEY ("technician_id", "service_type_id"),
  CONSTRAINT "vs_technician_service_types_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_technician_service_types_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- create index "vs_technician_service_types_type_idx" to table: "vs_technician_service_types"
CREATE INDEX "vs_technician_service_types_type_idx" ON "vs_technician_service_types" ("service_type_id");
-- set comment to table: "vs_technician_service_types"
COMMENT ON TABLE "vs_technician_service_types" IS 'Which service types a technician works on.';
-- enable row-level security for "vs_technician_service_types" table
ALTER TABLE "vs_technician_service_types" ENABLE ROW LEVEL SECURITY;

-- Policies: everyone in the module reads, Service set-up (admin) manages.
CREATE POLICY "Service types readable" ON "vs_service_types" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Service types managed" ON "vs_service_types" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
CREATE POLICY "Technician service types readable" ON "vs_technician_service_types" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Technician service types managed" ON "vs_technician_service_types" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));

-- The three service types (all five phases to start with; admins change them in Service set-up).
INSERT INTO vs_service_types (name, code, needs_vehicle, needs_serial, sort_order) VALUES
  ('Vehicle service', 'VS', true, false, 10),
  ('Electronics service', 'ES', false, true, 20),
  ('Battery service', 'BS', false, true, 30)
ON CONFLICT (code) DO NOTHING;

-- Job cards: service type (fixed once created) and the unit serviced (electronics / battery).
-- The registration number is required only for types that need a vehicle (checked by trigger).
ALTER TABLE "vs_job_cards"
  ALTER COLUMN "vehicle_reg_no" DROP NOT NULL,
  ADD COLUMN "service_type_id" uuid NULL,
  ADD COLUMN "unit_serial_no" text NULL,
  ADD COLUMN "unit_description" text NULL;
ALTER TABLE "vs_job_cards" DISABLE TRIGGER "vs_job_cards_before_update";
UPDATE vs_job_cards SET service_type_id = (SELECT id FROM vs_service_types WHERE code = 'VS') WHERE service_type_id IS NULL;
ALTER TABLE "vs_job_cards" ENABLE TRIGGER "vs_job_cards_before_update";
-- Backfilled above: every existing job card is Vehicle service.
-- atlas:nolint MF104
ALTER TABLE "vs_job_cards"
  ALTER COLUMN "service_type_id" SET NOT NULL,
  ADD CONSTRAINT "vs_job_cards_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION;
-- create index "vs_job_cards_service_type_idx" to table: "vs_job_cards"
CREATE INDEX "vs_job_cards_service_type_idx" ON "vs_job_cards" ("service_type_id", "status");
-- create index "vs_job_cards_serial_idx" to table: "vs_job_cards"
CREATE INDEX "vs_job_cards_serial_idx" ON "vs_job_cards" ("unit_serial_no");

-- Stages per service type (names unique within a type).
ALTER TABLE "vs_stages" ADD COLUMN "service_type_id" uuid NULL;
UPDATE vs_stages SET service_type_id = (SELECT id FROM vs_service_types WHERE code = 'VS') WHERE service_type_id IS NULL;
-- Backfilled above.
-- atlas:nolint MF104
ALTER TABLE "vs_stages"
  ALTER COLUMN "service_type_id" SET NOT NULL,
  ADD CONSTRAINT "vs_stages_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION;
DROP INDEX "vs_stages_name_idx";
CREATE UNIQUE INDEX "vs_stages_name_idx" ON "vs_stages" ("service_type_id", (lower(name)));

-- Problem types per service type.
ALTER TABLE "vs_problem_types" ADD COLUMN "service_type_id" uuid NULL;
UPDATE vs_problem_types SET service_type_id = (SELECT id FROM vs_service_types WHERE code = 'VS') WHERE service_type_id IS NULL;
-- Backfilled above.
-- atlas:nolint MF104
ALTER TABLE "vs_problem_types"
  ALTER COLUMN "service_type_id" SET NOT NULL,
  ADD CONSTRAINT "vs_problem_types_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION;
DROP INDEX "vs_problem_types_name_idx";
CREATE UNIQUE INDEX "vs_problem_types_name_idx" ON "vs_problem_types" ("service_type_id", (lower(name)));

-- General checklist per service type: set on general items, NULL on a problem type's items.
ALTER TABLE "vs_checklist_items" ADD COLUMN "service_type_id" uuid NULL;
UPDATE vs_checklist_items SET service_type_id = (SELECT id FROM vs_service_types WHERE code = 'VS') WHERE problem_type_id IS NULL AND service_type_id IS NULL;
ALTER TABLE "vs_checklist_items"
  ADD CONSTRAINT "vs_checklist_items_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  ADD CONSTRAINT "vs_checklist_items_owner_check" CHECK ((problem_type_id IS NULL) = (service_type_id IS NOT NULL));
-- create index "vs_checklist_items_general_idx" to table: "vs_checklist_items"
CREATE INDEX "vs_checklist_items_general_idx" ON "vs_checklist_items" ("service_type_id", "sort_order");
COMMENT ON TABLE "vs_checklist_items" IS 'Checklist items of a problem type, or (problem_type_id NULL, service_type_id set) the general checklist of a service type.';

-- Existing technicians work on vehicle service.
INSERT INTO vs_technician_service_types (technician_id, service_type_id)
SELECT t.id, s.id FROM vs_technicians t CROSS JOIN vs_service_types s WHERE s.code = 'VS'
ON CONFLICT DO NOTHING;

-- Starter stages for electronics and battery service (editable in Service set-up).
INSERT INTO vs_stages (service_type_id, name, sort_order)
SELECT s.id, v.name, v.sort_order
FROM vs_service_types s
JOIN (VALUES
  ('ES', 'Received', 10), ('ES', 'Diagnosis', 20), ('ES', 'Repair', 30), ('ES', 'Testing', 40),
  ('ES', 'Ready', 50), ('ES', 'Delivered', 60),
  ('BS', 'Received', 10), ('BS', 'Inspection & capacity test', 20), ('BS', 'Cell replacement / repair', 30),
  ('BS', 'Balancing & charging', 40), ('BS', 'Testing / QC', 50), ('BS', 'Ready', 60), ('BS', 'Delivered', 70)
) AS v(code, name, sort_order) ON v.code = s.code
ON CONFLICT (service_type_id, (lower(name))) DO NOTHING;

-- New job cards are numbered per service type (vs_service_type_counters) instead of JC-.
DROP SEQUENCE "vs_job_card_no_seq";

-- create "vs_fit_phase" function
CREATE FUNCTION "vs_fit_phase" ("p_phases" text[], "p_phase" text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  -- p_phase if the service type uses it, else the next phase it uses, else its last one.
  SELECT CASE
    WHEN p_phase = ANY (p_phases) THEN p_phase
    ELSE coalesce(
      (SELECT p FROM unnest(p_phases) AS p
       WHERE array_position(ARRAY['inspection', 'quotation', 'planning', 'scheduled', 'in_service'], p)
           > coalesce(array_position(ARRAY['inspection', 'quotation', 'planning', 'scheduled', 'in_service'], p_phase), 0)
       ORDER BY array_position(ARRAY['inspection', 'quotation', 'planning', 'scheduled', 'in_service'], p)
       LIMIT 1),
      p_phases[cardinality(p_phases)])
  END
$$;

-- create "vs_service_types_before_write" function
CREATE FUNCTION "vs_service_types_before_write" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  all_phases CONSTANT TEXT[] := ARRAY['inspection', 'quotation', 'planning', 'scheduled', 'in_service'];
BEGIN
  NEW.name := trim(NEW.name);
  NEW.code := upper(trim(NEW.code));
  IF NEW.phases IS NULL OR cardinality(NEW.phases) = 0 THEN
    RAISE EXCEPTION 'A service type needs at least one phase';
  END IF;
  IF NOT NEW.phases <@ all_phases THEN
    RAISE EXCEPTION 'Unknown phase in %', NEW.phases;
  END IF;
  -- Keep the phases in process order, each once.
  NEW.phases := ARRAY(SELECT a.p FROM unnest(all_phases) WITH ORDINALITY AS a(p, i) WHERE a.p = ANY (NEW.phases) ORDER BY a.i);
  IF TG_OP = 'UPDATE' AND NEW.code IS DISTINCT FROM OLD.code
     AND EXISTS (SELECT 1 FROM vs_job_cards c WHERE c.service_type_id = OLD.id) THEN
    RAISE EXCEPTION 'The number prefix cannot change once % has job cards', OLD.name;
  END IF;
  RETURN NEW;
END;
$$;
-- create trigger "vs_service_types_before_write"
CREATE TRIGGER "vs_service_types_before_write" BEFORE INSERT OR UPDATE ON "vs_service_types" FOR EACH ROW EXECUTE FUNCTION "vs_service_types_before_write"();

-- create "vs_service_types_after_update" function
CREATE FUNCTION "vs_service_types_after_update" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
BEGIN
  -- A phase taken out of the type: its open job cards move on to the next phase the type uses.
  IF NEW.phases IS DISTINCT FROM OLD.phases THEN
    PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
    UPDATE vs_job_cards SET phase = vs_fit_phase(NEW.phases, phase)
    WHERE service_type_id = NEW.id AND status = 'open' AND NOT (phase = ANY (NEW.phases));
    PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
  END IF;
  RETURN NEW;
END;
$$;
-- create trigger "vs_service_types_after_update"
CREATE TRIGGER "vs_service_types_after_update" AFTER UPDATE OF "phases" ON "vs_service_types" FOR EACH ROW EXECUTE FUNCTION "vs_service_types_after_update"();

-- modify "vs_job_cards_before_insert" function
CREATE OR REPLACE FUNCTION "vs_job_cards_before_insert" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  st vs_service_types%ROWTYPE;
  yr INTEGER;
  n INTEGER;
BEGIN
  SELECT * INTO st FROM vs_service_types WHERE id = NEW.service_type_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pick the service type of the job card'; END IF;
  IF NOT st.active THEN RAISE EXCEPTION '% is not in use', st.name; END IF;
  NEW.vehicle_reg_no := nullif(upper(trim(NEW.vehicle_reg_no)), '');
  NEW.unit_serial_no := nullif(upper(trim(NEW.unit_serial_no)), '');
  IF st.needs_vehicle AND NEW.vehicle_reg_no IS NULL THEN RAISE EXCEPTION 'Enter the vehicle registration number'; END IF;
  IF st.needs_serial AND NEW.unit_serial_no IS NULL THEN RAISE EXCEPTION 'Enter the serial number of the unit'; END IF;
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

-- modify "vs_job_cards_before_update" function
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
    IF NEW.delivered_at IS DISTINCT FROM OLD.delivered_at OR NEW.delivered_by IS DISTINCT FROM OLD.delivered_by THEN
      RAISE EXCEPTION 'Use "Record delivery" to set when the vehicle was delivered';
    END IF;
    IF NEW.expected_delivery_at IS DISTINCT FROM OLD.expected_delivery_at
       AND EXISTS (SELECT 1 FROM vs_job_card_delivery_revisions r WHERE r.job_card_id = OLD.id) THEN
      RAISE EXCEPTION 'The expected delivery date has been revised; use "Revise delivery date" instead';
    END IF;
  END IF;
  SELECT * INTO st FROM vs_service_types WHERE id = NEW.service_type_id;
  NEW.vehicle_reg_no := nullif(upper(trim(NEW.vehicle_reg_no)), '');
  NEW.unit_serial_no := nullif(upper(trim(NEW.unit_serial_no)), '');
  IF st.needs_vehicle AND NEW.vehicle_reg_no IS NULL AND OLD.vehicle_reg_no IS NOT NULL THEN
    RAISE EXCEPTION 'Enter the vehicle registration number';
  END IF;
  IF st.needs_serial AND NEW.unit_serial_no IS NULL AND OLD.unit_serial_no IS NOT NULL THEN
    RAISE EXCEPTION 'Enter the serial number of the unit';
  END IF;
  -- Reopened: back to a phase the service type still uses.
  IF NEW.status = 'open' AND OLD.status <> 'open' THEN
    NEW.phase := vs_fit_phase(st.phases, NEW.phase);
  END IF;
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

-- modify "vs_job_cards_add_general_checks" function: only the card's service type's checklist
CREATE OR REPLACE FUNCTION "vs_job_cards_add_general_checks" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO vs_job_card_checks (job_card_id, checklist_item_id, label, sort_order)
  SELECT NEW.id, i.id, i.label, i.sort_order
  FROM vs_checklist_items i
  WHERE i.problem_type_id IS NULL AND i.service_type_id = NEW.service_type_id AND i.active;
  RETURN NEW;
END;
$$;

-- modify "vs_set_job_card_phase" function: walks the service type's own phases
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
    END IF;
  ELSE
    RAISE EXCEPTION 'Move one phase at a time';
  END IF;
  PERFORM set_config('vehicle_service.status_change', 'on', TRUE);
  UPDATE vs_job_cards SET phase = p_phase WHERE id = p_job_card;
  PERFORM set_config('vehicle_service.status_change', 'off', TRUE);
END;
$$;

-- create "vs_job_card_problems_service_type_check" function
CREATE FUNCTION "vs_job_card_problems_service_type_check" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  type_id UUID;
BEGIN
  SELECT service_type_id INTO type_id FROM vs_job_cards WHERE id = NEW.job_card_id;
  IF NEW.problem_type_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.problem_type_id IS DISTINCT FROM OLD.problem_type_id)
     AND NOT EXISTS (SELECT 1 FROM vs_problem_types t WHERE t.id = NEW.problem_type_id AND t.service_type_id = type_id) THEN
    RAISE EXCEPTION 'This problem type belongs to another service type';
  END IF;
  IF NEW.technician_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.technician_id IS DISTINCT FROM OLD.technician_id)
     AND NOT EXISTS (SELECT 1 FROM vs_technician_service_types x WHERE x.technician_id = NEW.technician_id AND x.service_type_id = type_id) THEN
    RAISE EXCEPTION 'This technician does not work on this service type';
  END IF;
  RETURN NEW;
END;
$$;
-- create trigger "vs_job_card_problems_service_type_check"
CREATE TRIGGER "vs_job_card_problems_service_type_check" BEFORE INSERT OR UPDATE ON "vs_job_card_problems" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_service_type_check"();

-- create "vs_job_card_stage_logs_service_type_check" function
CREATE FUNCTION "vs_job_card_stage_logs_service_type_check" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  type_id UUID;
BEGIN
  SELECT service_type_id INTO type_id FROM vs_job_cards WHERE id = NEW.job_card_id;
  IF (TG_OP = 'INSERT' OR NEW.stage_id IS DISTINCT FROM OLD.stage_id)
     AND NOT EXISTS (SELECT 1 FROM vs_stages s WHERE s.id = NEW.stage_id AND s.service_type_id = type_id) THEN
    RAISE EXCEPTION 'This stage belongs to another service type';
  END IF;
  IF NEW.technician_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.technician_id IS DISTINCT FROM OLD.technician_id)
     AND NOT EXISTS (SELECT 1 FROM vs_technician_service_types x WHERE x.technician_id = NEW.technician_id AND x.service_type_id = type_id) THEN
    RAISE EXCEPTION 'This technician does not work on this service type';
  END IF;
  RETURN NEW;
END;
$$;
-- create trigger "vs_job_card_stage_logs_service_type_check"
CREATE TRIGGER "vs_job_card_stage_logs_service_type_check" BEFORE INSERT OR UPDATE ON "vs_job_card_stage_logs" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_stage_logs_service_type_check"();

-- Privileges (Atlas does not track them). vs_fit_phase is a plain helper for signed-in users;
-- the trigger functions cannot be called over the API.
REVOKE EXECUTE ON FUNCTION vs_fit_phase(text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_fit_phase(text[], text) TO authenticated, service_role;
