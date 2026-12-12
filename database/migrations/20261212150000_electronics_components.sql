-- KAN-122: electronics lists per component (charger, controller, motor, ...).
-- A problem type and a general checklist item can belong to one kind of unit; empty = every kind.
-- A job card then offers only the problem types and general checks of its unit's kind.
-- A problem type can also carry a fixed labour charge (instead of hours x the service type's rate).

ALTER TABLE "vs_problem_types"
  ADD COLUMN "unit_kind" text NULL,
  ADD COLUMN "labour_charge" numeric(12,2) NULL,
  ADD CONSTRAINT "vs_problem_types_unit_kind_check" CHECK (unit_kind IS NULL OR unit_kind = ANY (ARRAY['battery_pack'::text, 'controller'::text, 'charger'::text, 'motor'::text, 'other'::text])),
  ADD CONSTRAINT "vs_problem_types_labour_charge_check" CHECK (labour_charge IS NULL OR labour_charge >= 0);
COMMENT ON COLUMN "vs_problem_types"."unit_kind" IS 'The kind of unit this problem type is for (charger, controller, ...); null = every kind (KAN-122).';
COMMENT ON COLUMN "vs_problem_types"."labour_charge" IS 'Fixed labour charge for the problem; null = estimated hours x the service type labour rate (KAN-122).';

ALTER TABLE "vs_checklist_items"
  ADD COLUMN "unit_kind" text NULL,
  ADD CONSTRAINT "vs_checklist_items_unit_kind_check" CHECK ((unit_kind IS NULL OR unit_kind = ANY (ARRAY['battery_pack'::text, 'controller'::text, 'charger'::text, 'motor'::text, 'other'::text])) AND (unit_kind IS NULL OR problem_type_id IS NULL));
COMMENT ON COLUMN "vs_checklist_items"."unit_kind" IS 'General checklist only: the kind of unit the check is for; null = every kind (KAN-122).';

-- New job cards get the general checks of their service type for their unit's kind.
CREATE OR REPLACE FUNCTION "vs_job_cards_add_general_checks" () RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO vs_job_card_checks (job_card_id, checklist_item_id, label, sort_order)
  SELECT NEW.id, i.id, i.label, i.sort_order
  FROM vs_checklist_items i
  WHERE i.problem_type_id IS NULL AND i.service_type_id = NEW.service_type_id AND i.active
    AND (i.unit_kind IS NULL OR i.unit_kind = (SELECT u.kind FROM vs_units u WHERE u.id = NEW.unit_id));
  RETURN NEW;
END;
$$;

-- A problem's type must belong to the job card's service type and (KAN-122) fit its unit's kind.
CREATE OR REPLACE FUNCTION "vs_job_card_problems_service_type_check" () RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  type_id UUID;
  card_kind TEXT;
  type_kind TEXT;
BEGIN
  SELECT c.service_type_id, u.kind INTO type_id, card_kind
    FROM vs_job_cards c LEFT JOIN vs_units u ON u.id = c.unit_id
   WHERE c.id = NEW.job_card_id;
  IF NEW.problem_type_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.problem_type_id IS DISTINCT FROM OLD.problem_type_id) THEN
    IF NOT EXISTS (SELECT 1 FROM vs_problem_types t WHERE t.id = NEW.problem_type_id AND t.service_type_id = type_id) THEN
      RAISE EXCEPTION 'This problem type belongs to another service type';
    END IF;
    SELECT t.unit_kind INTO type_kind FROM vs_problem_types t WHERE t.id = NEW.problem_type_id;
    IF type_kind IS NOT NULL AND type_kind IS DISTINCT FROM card_kind THEN
      RAISE EXCEPTION 'This problem type is for another kind of unit';
    END IF;
  END IF;
  IF NEW.technician_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.technician_id IS DISTINCT FROM OLD.technician_id)
     AND NOT EXISTS (SELECT 1 FROM vs_technician_service_types x WHERE x.technician_id = NEW.technician_id AND x.service_type_id = type_id) THEN
    RAISE EXCEPTION 'This technician does not work on this service type';
  END IF;
  RETURN NEW;
END;
$$;
