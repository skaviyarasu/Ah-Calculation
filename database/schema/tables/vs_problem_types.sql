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
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_problem_types_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_problem_types_analysis_hours_check" CHECK ((analysis_hours IS NULL) OR (analysis_hours > (0)::numeric)),
  CONSTRAINT "vs_problem_types_outsource_days_check" CHECK ((outsource_days IS NULL) OR (outsource_days > 0)),
  CONSTRAINT "vs_problem_types_standard_hours_check" CHECK ((standard_hours IS NULL) OR (standard_hours >= (0)::numeric))
);
-- create index "vs_problem_types_name_idx" to table: "vs_problem_types"
CREATE UNIQUE INDEX "vs_problem_types_name_idx" ON "vs_problem_types" ("service_type_id", (lower(name)));
-- set comment to table: "vs_problem_types"
COMMENT ON TABLE "vs_problem_types" IS 'Problem catalog: kinds of problems with their checklist (vs_checklist_items) and standard hours.';
-- set comment to column: "needs_analysis" on table: "vs_problem_types"
COMMENT ON COLUMN "vs_problem_types"."needs_analysis" IS 'Default for new problems of this type: needs an analysis before it can be quoted (KAN-103).';
-- set comment to column: "analysis_hours" on table: "vs_problem_types"
COMMENT ON COLUMN "vs_problem_types"."analysis_hours" IS 'Default analysis time budget in hours (shop working time).';
-- set comment to column: "is_outsourced" on table: "vs_problem_types"
COMMENT ON COLUMN "vs_problem_types"."is_outsourced" IS 'Default for new problems of this type: the work is done by an outside vendor (KAN-92).';
-- enable row-level security for "vs_problem_types" table
ALTER TABLE "vs_problem_types" ENABLE ROW LEVEL SECURITY;
-- set comment to column: "no_spares_needed" on table: "vs_problem_types"
COMMENT ON COLUMN "vs_problem_types"."no_spares_needed" IS 'Default for new problems of this type: no spares needed, so spares start as in hand (KAN-104).';
