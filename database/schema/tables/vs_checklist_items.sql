-- atlas:import vs_problem_types.sql
-- atlas:import vs_service_types.sql

-- create "vs_checklist_items" table
CREATE TABLE "vs_checklist_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "problem_type_id" uuid NULL,
  "label" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "service_type_id" uuid NULL,
  "unit_kind" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_checklist_items_problem_type_id_fkey" FOREIGN KEY ("problem_type_id") REFERENCES "vs_problem_types" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_checklist_items_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_checklist_items_owner_check" CHECK ((problem_type_id IS NULL) = (service_type_id IS NOT NULL)),
  CONSTRAINT "vs_checklist_items_unit_kind_check" CHECK (((unit_kind IS NULL) OR (unit_kind = ANY (ARRAY['battery_pack'::text, 'controller'::text, 'charger'::text, 'motor'::text, 'other'::text]))) AND ((unit_kind IS NULL) OR (problem_type_id IS NULL)))
);
-- create index "vs_checklist_items_general_idx" to table: "vs_checklist_items"
CREATE INDEX "vs_checklist_items_general_idx" ON "vs_checklist_items" ("service_type_id", "sort_order");
-- create index "vs_checklist_items_type_idx" to table: "vs_checklist_items"
CREATE INDEX "vs_checklist_items_type_idx" ON "vs_checklist_items" ("problem_type_id", "sort_order");
-- set comment to table: "vs_checklist_items"
COMMENT ON TABLE "vs_checklist_items" IS 'Checklist items of a problem type, or (problem_type_id NULL, service_type_id set) the general checklist of a service type.';
-- set comment to column: "unit_kind" on table: "vs_checklist_items"
COMMENT ON COLUMN "vs_checklist_items"."unit_kind" IS 'General checklist only: the kind of unit the check is for; null = every kind (KAN-122).';
-- enable row-level security for "vs_checklist_items" table
ALTER TABLE "vs_checklist_items" ENABLE ROW LEVEL SECURITY;
