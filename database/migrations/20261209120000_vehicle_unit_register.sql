-- KAN-85: vehicle and unit register. Vehicles are registered (RTO number) or unregistered (unique
-- chassis number). Units (battery packs, controllers, chargers, ...) carry our own tag on a QR
-- sticker: app-generated (U-000001) or typed in from a pre-printed sticker. Job cards link to a
-- vehicle and/or a unit; the free-text vehicle / serial columns move into them and are dropped.

-- create "vs_vehicles" table
CREATE TABLE "vs_vehicles" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "registration_type" text NOT NULL DEFAULT 'registered',
  "reg_no" text NULL,
  "chassis_no" text NULL,
  "make_model" text NULL,
  "notes" text NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_vehicles_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_vehicles_registration_type_check" CHECK (registration_type = ANY (ARRAY['registered'::text, 'unregistered'::text])),
  CONSTRAINT "vs_vehicles_number_check" CHECK (((registration_type = 'registered'::text) AND (reg_no IS NOT NULL)) OR ((registration_type = 'unregistered'::text) AND (reg_no IS NULL) AND (chassis_no IS NOT NULL)))
);
-- create index "vs_vehicles_reg_no_key" to table: "vs_vehicles"
CREATE UNIQUE INDEX "vs_vehicles_reg_no_key" ON "vs_vehicles" ("reg_no") WHERE (reg_no IS NOT NULL);
-- create index "vs_vehicles_chassis_no_key" to table: "vs_vehicles"
CREATE UNIQUE INDEX "vs_vehicles_chassis_no_key" ON "vs_vehicles" ("chassis_no") WHERE (chassis_no IS NOT NULL);
-- set comment to table: "vs_vehicles"
COMMENT ON TABLE "vs_vehicles" IS 'Vehicles: registered (RTO number) or unregistered (chassis number); numbers stored upper case without spaces or dashes.';
-- enable row-level security for "vs_vehicles" table
ALTER TABLE "vs_vehicles" ENABLE ROW LEVEL SECURITY;

-- create "vs_units" table
CREATE TABLE "vs_units" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tag_no" text NOT NULL,
  "kind" text NOT NULL DEFAULT 'other',
  "manufacturer_serial" text NULL,
  "description" text NULL,
  "vehicle_id" uuid NULL,
  "notes" text NULL,
  "label_printed_at" timestamptz NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_units_tag_no_key" UNIQUE ("tag_no"),
  CONSTRAINT "vs_units_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_units_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vs_vehicles" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_units_kind_check" CHECK (kind = ANY (ARRAY['battery_pack'::text, 'controller'::text, 'charger'::text, 'motor'::text, 'other'::text])),
  CONSTRAINT "vs_units_tag_no_check" CHECK (tag_no ~ '^[A-Z0-9][A-Z0-9-]{1,29}$'::text)
);
-- create index "vs_units_serial_idx" to table: "vs_units"
CREATE INDEX "vs_units_serial_idx" ON "vs_units" ("manufacturer_serial");
-- create index "vs_units_vehicle_idx" to table: "vs_units"
CREATE INDEX "vs_units_vehicle_idx" ON "vs_units" ("vehicle_id");
-- set comment to table: "vs_units"
COMMENT ON TABLE "vs_units" IS 'Serviced units (battery pack, controller, charger, ...) identified by our sticker tag (QR + number); manufacturer serial optional.';
-- enable row-level security for "vs_units" table
ALTER TABLE "vs_units" ENABLE ROW LEVEL SECURITY;

-- create "vs_unit_tag_counter" table
CREATE TABLE "vs_unit_tag_counter" (
  "id" boolean NOT NULL DEFAULT true,
  "last_no" integer NOT NULL DEFAULT 0,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_unit_tag_counter_one_row" CHECK (id)
);
-- set comment to table: "vs_unit_tag_counter"
COMMENT ON TABLE "vs_unit_tag_counter" IS 'Last app-generated unit tag number (U-000001); written only by vs_units_before_write (no policies).';
-- enable row-level security for "vs_unit_tag_counter" table
ALTER TABLE "vs_unit_tag_counter" ENABLE ROW LEVEL SECURITY;
INSERT INTO vs_unit_tag_counter (id, last_no) VALUES (true, 0) ON CONFLICT DO NOTHING;

-- Policies: everyone in the module reads; whoever manages job cards registers and edits.
CREATE POLICY "Vehicles readable" ON "vs_vehicles" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Vehicles added" ON "vs_vehicles" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_job_cards'::text));
CREATE POLICY "Vehicles edited" ON "vs_vehicles" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text));
CREATE POLICY "Units readable" ON "vs_units" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Units added" ON "vs_units" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_job_cards'::text));
CREATE POLICY "Units edited" ON "vs_units" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text));

-- create "vs_normalize_number" function
CREATE FUNCTION "vs_normalize_number" ("p_value" text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  -- Registration / chassis numbers: upper case, letters and digits only; empty -> NULL.
  SELECT nullif(regexp_replace(upper(coalesce(p_value, '')), '[^A-Z0-9]', '', 'g'), '')
$$;

-- create "vs_vehicles_before_write" function
CREATE FUNCTION "vs_vehicles_before_write" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.reg_no := vs_normalize_number(NEW.reg_no);
  NEW.chassis_no := vs_normalize_number(NEW.chassis_no);
  NEW.make_model := nullif(trim(NEW.make_model), '');
  IF NEW.registration_type = 'registered' AND NEW.reg_no IS NULL THEN
    RAISE EXCEPTION 'Enter the registration number';
  END IF;
  IF NEW.registration_type = 'unregistered' THEN
    IF NEW.chassis_no IS NULL THEN RAISE EXCEPTION 'Enter the chassis number'; END IF;
    NEW.reg_no := NULL;
  END IF;
  IF NEW.reg_no IS NOT NULL AND EXISTS (SELECT 1 FROM vs_vehicles v WHERE v.reg_no = NEW.reg_no AND v.id <> NEW.id) THEN
    RAISE EXCEPTION 'A vehicle with registration number % already exists', NEW.reg_no;
  END IF;
  IF NEW.chassis_no IS NOT NULL AND EXISTS (SELECT 1 FROM vs_vehicles v WHERE v.chassis_no = NEW.chassis_no AND v.id <> NEW.id) THEN
    RAISE EXCEPTION 'A vehicle with chassis number % already exists', NEW.chassis_no;
  END IF;
  RETURN NEW;
END;
$$;
-- create trigger "vs_vehicles_before_write"
CREATE TRIGGER "vs_vehicles_before_write" BEFORE INSERT OR UPDATE ON "vs_vehicles" FOR EACH ROW EXECUTE FUNCTION "vs_vehicles_before_write"();

-- create "vs_units_before_write" function
CREATE FUNCTION "vs_units_before_write" () RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET "search_path" = public AS $$
DECLARE
  n INTEGER;
BEGIN
  NEW.tag_no := nullif(upper(regexp_replace(trim(coalesce(NEW.tag_no, '')), '\s+', '', 'g')), '');
  NEW.manufacturer_serial := nullif(upper(trim(NEW.manufacturer_serial)), '');
  NEW.description := nullif(trim(NEW.description), '');
  IF TG_OP = 'INSERT' THEN
    IF NEW.tag_no IS NULL THEN
      -- Next free app tag (skips numbers already used by typed-in stickers).
      LOOP
        UPDATE vs_unit_tag_counter SET last_no = last_no + 1 WHERE id RETURNING last_no INTO n;
        NEW.tag_no := 'U-' || lpad(n::TEXT, greatest(6, length(n::TEXT)), '0');
        EXIT WHEN NOT EXISTS (SELECT 1 FROM vs_units u WHERE u.tag_no = NEW.tag_no);
      END LOOP;
      NEW.label_printed_at := NULL;
    ELSE
      -- A pre-printed sticker is already on the unit.
      NEW.label_printed_at := coalesce(NEW.label_printed_at, timezone('utc', now()));
    END IF;
  ELSIF NEW.tag_no IS DISTINCT FROM OLD.tag_no THEN
    RAISE EXCEPTION 'The tag of a unit cannot change';
  END IF;
  IF NEW.tag_no !~ '^[A-Z0-9][A-Z0-9-]{1,29}$' THEN
    RAISE EXCEPTION 'A tag is 2 to 30 letters, digits or dashes (got %)', NEW.tag_no;
  END IF;
  IF TG_OP = 'INSERT' AND EXISTS (SELECT 1 FROM vs_units u WHERE u.tag_no = NEW.tag_no) THEN
    RAISE EXCEPTION 'Tag % is already on another unit', NEW.tag_no;
  END IF;
  RETURN NEW;
END;
$$;
-- create trigger "vs_units_before_write"
CREATE TRIGGER "vs_units_before_write" BEFORE INSERT OR UPDATE ON "vs_units" FOR EACH ROW EXECUTE FUNCTION "vs_units_before_write"();

-- Job cards link to the register (a few hundred rows: the brief lock while the keys are checked is fine).
-- atlas:nolint PG306
ALTER TABLE "vs_job_cards"
  ADD COLUMN "vehicle_id" uuid NULL,
  ADD COLUMN "unit_id" uuid NULL,
  ADD CONSTRAINT "vs_job_cards_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vs_vehicles" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  ADD CONSTRAINT "vs_job_cards_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "vs_units" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION;
-- create index "vs_job_cards_vehicle_idx" to table: "vs_job_cards"
CREATE INDEX "vs_job_cards_vehicle_idx" ON "vs_job_cards" ("vehicle_id");
-- create index "vs_job_cards_unit_idx" to table: "vs_job_cards"
CREATE INDEX "vs_job_cards_unit_idx" ON "vs_job_cards" ("unit_id");

-- Move existing free-text numbers into the register (registration numbers -> registered vehicles,
-- serial numbers -> units with a new tag, the serial kept as manufacturer serial).
INSERT INTO vs_vehicles (registration_type, reg_no, make_model, created_by, created_at)
SELECT DISTINCT ON (vs_normalize_number(c.vehicle_reg_no))
  'registered', vs_normalize_number(c.vehicle_reg_no), c.vehicle_make_model, c.created_by, c.created_at
FROM vs_job_cards c
WHERE vs_normalize_number(c.vehicle_reg_no) IS NOT NULL
ORDER BY vs_normalize_number(c.vehicle_reg_no), (c.vehicle_make_model IS NULL), c.created_at DESC;
INSERT INTO vs_units (kind, manufacturer_serial, description, created_by, created_at)
SELECT DISTINCT ON (upper(trim(c.unit_serial_no)))
  CASE t.code WHEN 'BS' THEN 'battery_pack' ELSE 'other' END, c.unit_serial_no, c.unit_description, c.created_by, c.created_at
FROM vs_job_cards c JOIN vs_service_types t ON t.id = c.service_type_id
WHERE nullif(trim(c.unit_serial_no), '') IS NOT NULL
ORDER BY upper(trim(c.unit_serial_no)), c.created_at DESC;
ALTER TABLE "vs_job_cards" DISABLE TRIGGER "vs_job_cards_before_update";
UPDATE vs_job_cards c SET vehicle_id = v.id FROM vs_vehicles v WHERE v.reg_no = vs_normalize_number(c.vehicle_reg_no);
UPDATE vs_job_cards c SET unit_id = u.id FROM vs_units u WHERE u.manufacturer_serial = upper(trim(c.unit_serial_no));
ALTER TABLE "vs_job_cards" ENABLE TRIGGER "vs_job_cards_before_update";
-- A unit that came in with a vehicle belongs to it.
UPDATE vs_units u SET vehicle_id = c.vehicle_id FROM vs_job_cards c WHERE c.unit_id = u.id AND u.vehicle_id IS NULL AND c.vehicle_id IS NOT NULL;

-- modify "vs_job_cards_before_insert" function: vehicle / unit instead of free-text numbers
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

-- The free-text columns are now in vs_vehicles / vs_units (moved above).
DROP INDEX "vs_job_cards_reg_idx";
DROP INDEX "vs_job_cards_serial_idx";
-- Dropped on purpose: this PR's app reads vs_vehicles / vs_units; deploy the app with the migration.
-- atlas:nolint DS103 BC104
ALTER TABLE "vs_job_cards"
  DROP COLUMN "vehicle_reg_no",
  DROP COLUMN "vehicle_make_model",
  DROP COLUMN "unit_serial_no",
  DROP COLUMN "unit_description";
COMMENT ON COLUMN "vs_service_types"."needs_serial" IS 'The job card needs a unit (vs_units, identified by its sticker tag).';
COMMENT ON COLUMN "vs_service_types"."needs_vehicle" IS 'The job card needs a vehicle (vs_vehicles).';

-- Privileges (Atlas does not track them).
REVOKE EXECUTE ON FUNCTION vs_normalize_number(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION vs_normalize_number(text) TO authenticated, service_role;
