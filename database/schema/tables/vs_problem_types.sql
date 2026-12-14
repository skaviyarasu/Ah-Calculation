-- atlas:import vs_service_types.sql

-- create "vs_problem_types" table
CREATE TABLE "vs_problem_types" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "description" text NULL,
  "standard_hours" numeric NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "service_type_id" uuid NOT NULL,
  "needs_analysis" boolean NOT NULL DEFAULT false,
  "analysis_hours" numeric(6,2) NULL,
  "is_outsourced" boolean NOT NULL DEFAULT false,
  "outsource_days" integer NULL,
  "no_spares_needed" boolean NOT NULL DEFAULT false,
  "unit_kind" text NULL,
  "labour_charge" numeric(12,2) NULL,
  "is_package" boolean NOT NULL DEFAULT false,
  "is_field_fee" boolean NOT NULL DEFAULT false,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_problem_types_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_problem_types_auto_kind_check" CHECK (NOT (is_package AND is_field_fee)),
  CONSTRAINT "vs_problem_types_analysis_hours_check" CHECK ((analysis_hours IS NULL) OR (analysis_hours > (0)::numeric)),
  CONSTRAINT "vs_problem_types_labour_charge_check" CHECK ((labour_charge IS NULL) OR (labour_charge >= (0)::numeric)),
  CONSTRAINT "vs_problem_types_outsource_days_check" CHECK ((outsource_days IS NULL) OR (outsource_days > 0)),
  CONSTRAINT "vs_problem_types_standard_hours_check" CHECK ((standard_hours IS NULL) OR (standard_hours >= (0)::numeric)),
  CONSTRAINT "vs_problem_types_unit_kind_check" CHECK ((unit_kind IS NULL) OR (unit_kind = ANY (ARRAY['battery_pack'::text, 'controller'::text, 'charger'::text, 'motor'::text, 'other'::text])))
);
-- create index "vs_problem_types_name_idx" to table: "vs_problem_types"
CREATE UNIQUE INDEX "vs_problem_types_name_idx" ON "vs_problem_types" ("service_type_id", (lower(name)));
-- create index "vs_problem_types_field_fee_idx" to table: "vs_problem_types"
CREATE UNIQUE INDEX "vs_problem_types_field_fee_idx" ON "vs_problem_types" ("service_type_id") WHERE is_field_fee;
-- create index "vs_problem_types_package_idx" to table: "vs_problem_types"
CREATE UNIQUE INDEX "vs_problem_types_package_idx" ON "vs_problem_types" ("service_type_id") WHERE is_package;
-- set comment to table: "vs_problem_types"
COMMENT ON TABLE "vs_problem_types" IS 'Problem catalog: kinds of problems with their checklist (vs_checklist_items) and standard hours.';
-- set comment to column: "needs_analysis" on table: "vs_problem_types"
COMMENT ON COLUMN "vs_problem_types"."needs_analysis" IS 'Default for new problems of this type: needs an analysis before it can be quoted (KAN-103).';
-- set comment to column: "analysis_hours" on table: "vs_problem_types"
COMMENT ON COLUMN "vs_problem_types"."analysis_hours" IS 'Default analysis time budget in hours (shop working time).';
-- set comment to column: "is_outsourced" on table: "vs_problem_types"
COMMENT ON COLUMN "vs_problem_types"."is_outsourced" IS 'Default for new problems of this type: the work is done by an outside vendor (KAN-92).';
-- set comment to column: "no_spares_needed" on table: "vs_problem_types"
COMMENT ON COLUMN "vs_problem_types"."no_spares_needed" IS 'Default for new problems of this type: no spares needed, so spares start as in hand (KAN-104).';
-- set comment to column: "unit_kind" on table: "vs_problem_types"
COMMENT ON COLUMN "vs_problem_types"."unit_kind" IS 'The kind of unit this problem type is for (charger, controller, ...); null = every kind (KAN-122).';
-- set comment to column: "labour_charge" on table: "vs_problem_types"
COMMENT ON COLUMN "vs_problem_types"."labour_charge" IS 'Fixed labour charge for the problem; null = estimated hours x the service type labour rate (KAN-122).';
-- set comment to column: "is_field_fee" on table: "vs_problem_types"
COMMENT ON COLUMN "vs_problem_types"."is_field_fee" IS 'The field visit charge of its service type (at most one): added to every field service job card; its labour charge is the travel fee (KAN-127).';
-- set comment to column: "is_package" on table: "vs_problem_types"
COMMENT ON COLUMN "vs_problem_types"."is_package" IS 'The general service package of its service type (at most one): added to every general service job card; its labour charge is the package price (KAN-126).';
-- enable row-level security for "vs_problem_types" table
ALTER TABLE "vs_problem_types" ENABLE ROW LEVEL SECURITY;
