-- atlas:import vs_problem_types.sql

-- create "vs_checklist_items" table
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
-- create index "vs_checklist_items_type_idx" to table: "vs_checklist_items"
CREATE INDEX "vs_checklist_items_type_idx" ON "vs_checklist_items" ("problem_type_id", "sort_order");
-- set comment to table: "vs_checklist_items"
COMMENT ON TABLE "vs_checklist_items" IS 'Checklist items of a problem type; problem_type_id NULL = the general checklist every job card gets.';
-- enable row-level security for "vs_checklist_items" table
ALTER TABLE "vs_checklist_items" ENABLE ROW LEVEL SECURITY;
