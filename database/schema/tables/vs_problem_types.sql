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
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_problem_types_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "vs_service_types" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_problem_types_standard_hours_check" CHECK ((standard_hours IS NULL) OR (standard_hours >= (0)::numeric))
);
-- create index "vs_problem_types_name_idx" to table: "vs_problem_types"
CREATE UNIQUE INDEX "vs_problem_types_name_idx" ON "vs_problem_types" ("service_type_id", (lower(name)));
-- set comment to table: "vs_problem_types"
COMMENT ON TABLE "vs_problem_types" IS 'Problem catalog: kinds of problems with their checklist (vs_checklist_items) and standard hours.';
-- enable row-level security for "vs_problem_types" table
ALTER TABLE "vs_problem_types" ENABLE ROW LEVEL SECURITY;
