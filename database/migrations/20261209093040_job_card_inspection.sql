-- Create "vs_problem_types" table
CREATE TABLE "vs_problem_types" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "description" text NULL,
  "standard_hours" numeric NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_problem_types_standard_hours_check" CHECK ((standard_hours IS NULL) OR (standard_hours >= (0)::numeric))
);
-- Create index "vs_problem_types_name_idx" to table: "vs_problem_types"
CREATE UNIQUE INDEX "vs_problem_types_name_idx" ON "vs_problem_types" ((lower(name)));
-- Set comment to table: "vs_problem_types"
COMMENT ON TABLE "vs_problem_types" IS 'Problem catalog: kinds of problems with their checklist (vs_checklist_items) and standard hours.';
-- Enable row-level security for "vs_problem_types" table
ALTER TABLE "vs_problem_types" ENABLE ROW LEVEL SECURITY;
-- Create "vs_checklist_items" table
CREATE TABLE "vs_checklist_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "problem_type_id" uuid NULL,
  "label" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_checklist_items_problem_type_id_fkey" FOREIGN KEY ("problem_type_id") REFERENCES "vs_problem_types" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- Create index "vs_checklist_items_type_idx" to table: "vs_checklist_items"
CREATE INDEX "vs_checklist_items_type_idx" ON "vs_checklist_items" ("problem_type_id", "sort_order");
-- Set comment to table: "vs_checklist_items"
COMMENT ON TABLE "vs_checklist_items" IS 'Checklist items of a problem type; problem_type_id NULL = the general checklist every job card gets.';
-- Enable row-level security for "vs_checklist_items" table
ALTER TABLE "vs_checklist_items" ENABLE ROW LEVEL SECURITY;
-- Create policy "Checklist items managed"
CREATE POLICY "Checklist items managed" ON "vs_checklist_items" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
-- Create policy "Checklist items readable"
CREATE POLICY "Checklist items readable" ON "vs_checklist_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
-- Modify "vs_job_cards" table
ALTER TABLE "vs_job_cards" ADD CONSTRAINT "vs_job_cards_phase_check" CHECK (phase = ANY (ARRAY['inspection'::text, 'quotation'::text, 'planning'::text, 'scheduled'::text, 'in_service'::text])), ADD COLUMN "phase" text NOT NULL DEFAULT 'inspection';
-- Modify "vs_job_card_problems" table
ALTER TABLE "vs_job_card_problems" ADD CONSTRAINT "vs_job_card_problems_source_check" CHECK (source = ANY (ARRAY['customer'::text, 'inspection'::text])), ADD COLUMN "problem_type_id" uuid NULL, ADD COLUMN "source" text NOT NULL DEFAULT 'customer', ADD CONSTRAINT "vs_job_card_problems_problem_type_id_fkey" FOREIGN KEY ("problem_type_id") REFERENCES "vs_problem_types" ("id") ON UPDATE NO ACTION ON DELETE SET NULL;
-- Create "vs_job_card_checks" table
CREATE TABLE "vs_job_card_checks" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "problem_id" uuid NULL,
  "checklist_item_id" uuid NULL,
  "label" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "result" text NULL,
  "notes" text NULL,
  "raised_problem_id" uuid NULL,
  "checked_by" uuid NULL,
  "checked_at" timestamptz NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_checks_checked_by_fkey" FOREIGN KEY ("checked_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_checks_checklist_item_id_fkey" FOREIGN KEY ("checklist_item_id") REFERENCES "vs_checklist_items" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_checks_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_checks_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_checks_raised_problem_id_fkey" FOREIGN KEY ("raised_problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_checks_result_check" CHECK (result = ANY (ARRAY['ok'::text, 'not_ok'::text, 'na'::text]))
);
-- Create index "vs_job_card_checks_card_idx" to table: "vs_job_card_checks"
CREATE INDEX "vs_job_card_checks_card_idx" ON "vs_job_card_checks" ("job_card_id");
-- Set comment to table: "vs_job_card_checks"
COMMENT ON TABLE "vs_job_card_checks" IS 'Inspection checks of a job card: per problem (problem_id) or general (NULL). A Not OK general check can raise a new problem.';
-- Enable row-level security for "vs_job_card_checks" table
ALTER TABLE "vs_job_card_checks" ENABLE ROW LEVEL SECURITY;
-- Create policy "Checks edited while open"
CREATE POLICY "Checks edited while open" ON "vs_job_card_checks" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text) AND (vs_job_card_status(job_card_id) = 'open'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (vs_job_card_status(job_card_id) = 'open'::text));
-- Create policy "Checks readable"
CREATE POLICY "Checks readable" ON "vs_job_card_checks" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
-- Create policy "Problem types managed"
CREATE POLICY "Problem types managed" ON "vs_problem_types" AS PERMISSIVE FOR ALL TO PUBLIC USING (vehicle_service_can('manage_service_setup'::text)) WITH CHECK (vehicle_service_can('manage_service_setup'::text));
-- Create policy "Problem types readable"
CREATE POLICY "Problem types readable" ON "vs_problem_types" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
-- Create "vs_job_card_problems_type_checks" function
CREATE FUNCTION "vs_job_card_problems_type_checks" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.problem_type_id IS NOT DISTINCT FROM OLD.problem_type_id THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    DELETE FROM vs_job_card_checks c
    WHERE c.problem_id = NEW.id AND c.result IS NULL AND c.checklist_item_id IS NOT NULL;
  END IF;
  IF NEW.problem_type_id IS NOT NULL THEN
    INSERT INTO vs_job_card_checks (job_card_id, problem_id, checklist_item_id, label, sort_order)
    SELECT NEW.job_card_id, NEW.id, i.id, i.label, i.sort_order
    FROM vs_checklist_items i
    WHERE i.problem_type_id = NEW.problem_type_id AND i.active
      AND NOT EXISTS (SELECT 1 FROM vs_job_card_checks c WHERE c.problem_id = NEW.id AND c.checklist_item_id = i.id);
  END IF;
  RETURN NEW;
END;
$$;
-- Create trigger "vs_job_card_problems_type_checks"
CREATE TRIGGER "vs_job_card_problems_type_checks" AFTER INSERT OR UPDATE OF "problem_type_id" ON "vs_job_card_problems" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_problems_type_checks"();
-- Create "vs_job_cards_add_general_checks" function
CREATE FUNCTION "vs_job_cards_add_general_checks" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO vs_job_card_checks (job_card_id, checklist_item_id, label, sort_order)
  SELECT NEW.id, i.id, i.label, i.sort_order
  FROM vs_checklist_items i
  WHERE i.problem_type_id IS NULL AND i.active;
  RETURN NEW;
END;
$$;
-- Create trigger "vs_job_cards_add_general_checks"
CREATE TRIGGER "vs_job_cards_add_general_checks" AFTER INSERT ON "vs_job_cards" FOR EACH ROW EXECUTE FUNCTION "vs_job_cards_add_general_checks"();
-- Create "vs_job_card_checks_before_write" function
CREATE FUNCTION "vs_job_card_checks_before_write" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.result IS DISTINCT FROM OLD.result THEN
    IF NEW.result IS NULL THEN
      NEW.checked_by := NULL;
      NEW.checked_at := NULL;
    ELSE
      NEW.checked_by := auth.uid();
      NEW.checked_at := timezone('utc', now());
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
-- Create trigger "vs_job_card_checks_before_write"
CREATE TRIGGER "vs_job_card_checks_before_write" BEFORE INSERT OR UPDATE ON "vs_job_card_checks" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_checks_before_write"();
-- Create trigger "vs_job_card_checks_problem_check"
CREATE TRIGGER "vs_job_card_checks_problem_check" BEFORE INSERT OR UPDATE ON "vs_job_card_checks" FOR EACH ROW EXECUTE FUNCTION "vs_job_card_child_matches_problem"();
-- Modify "vs_job_cards_before_insert" function
CREATE OR REPLACE FUNCTION "vs_job_cards_before_insert" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.job_card_no IS NULL OR NEW.job_card_no = '' THEN
    NEW.job_card_no := 'JC-' || to_char(timezone('utc', now()), 'YYYY') || '-' || lpad(nextval('vs_job_card_no_seq')::TEXT, 4, '0');
  END IF;
  NEW.status := 'open';
  NEW.phase := 'inspection';
  NEW.vehicle_reg_no := upper(trim(NEW.vehicle_reg_no));
  RETURN NEW;
END;
$$;
-- Modify "vs_job_cards_before_update" function
CREATE OR REPLACE FUNCTION "vs_job_cards_before_update" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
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
  NEW.vehicle_reg_no := upper(trim(NEW.vehicle_reg_no));
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;
-- Create "vs_raise_problem_from_check" function
CREATE FUNCTION "vs_raise_problem_from_check" ("p_check" uuid) RETURNS uuid LANGUAGE plpgsql SET "search_path" = public AS $$
DECLARE
  chk vs_job_card_checks%ROWTYPE;
  new_id UUID;
BEGIN
  SELECT * INTO chk FROM vs_job_card_checks WHERE id = p_check FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Check not found'; END IF;
  IF chk.result IS DISTINCT FROM 'not_ok' THEN RAISE EXCEPTION 'Only a Not OK check can be raised as a problem'; END IF;
  IF chk.raised_problem_id IS NOT NULL THEN RAISE EXCEPTION 'This check has already been raised as a problem'; END IF;
  INSERT INTO vs_job_card_problems (job_card_id, description, source, sort_order)
  SELECT chk.job_card_id,
         chk.label || COALESCE(': ' || NULLIF(trim(chk.notes), ''), ''),
         'inspection',
         COALESCE(max(p.sort_order), 0) + 1
  FROM vs_job_card_problems p WHERE p.job_card_id = chk.job_card_id
  RETURNING id INTO new_id;
  UPDATE vs_job_card_checks SET raised_problem_id = new_id WHERE id = p_check;
  RETURN new_id;
END;
$$;
-- Create "vs_set_job_card_phase" function
CREATE FUNCTION "vs_set_job_card_phase" ("p_job_card" uuid, "p_phase" text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  phases CONSTANT TEXT[] := ARRAY['inspection', 'quotation', 'planning', 'scheduled', 'in_service'];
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
  cur := array_position(phases, card.phase);
  target := array_position(phases, p_phase);
  IF target IS NULL THEN RAISE EXCEPTION 'Unknown phase %', p_phase; END IF;
  IF target = cur - 1 THEN
    IF NOT is_current_user_admin() THEN
      RAISE EXCEPTION 'Only an administrator can move a job card back a phase';
    END IF;
  ELSIF target = cur + 1 THEN
    IF p_phase = 'quotation' THEN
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

-- ---------------------------------------------------------------------------------------
-- Written by hand (see database/README.md): privileges.
REVOKE ALL ON FUNCTION vs_set_job_card_phase(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION vs_raise_problem_from_check(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_set_job_card_phase(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION vs_raise_problem_from_check(uuid) TO authenticated, service_role;
