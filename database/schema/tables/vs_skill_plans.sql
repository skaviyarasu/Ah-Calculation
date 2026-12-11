-- atlas:import vs_technicians.sql
-- atlas:import vs_problem_types.sql

-- create "vs_skill_plans" table
CREATE TABLE "vs_skill_plans" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "technician_id" uuid NOT NULL,
  "problem_type_id" uuid NOT NULL,
  "target_level" smallint NOT NULL,
  "action" text NOT NULL,
  "due_date" date NOT NULL,
  "next_review_on" date NOT NULL,
  "review_note" text NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "closed_at" timestamptz NULL,
  "close_note" text NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_skill_plans_problem_type_id_fkey" FOREIGN KEY ("problem_type_id") REFERENCES "vs_problem_types" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_skill_plans_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_skill_plans_action_check" CHECK (btrim(action) <> ''::text),
  CONSTRAINT "vs_skill_plans_close_note_check" CHECK ((closed_at IS NULL) OR ((close_note IS NOT NULL) AND (btrim(close_note) <> ''::text))),
  CONSTRAINT "vs_skill_plans_target_level_check" CHECK ((target_level >= 1) AND (target_level <= 4))
);
-- create index "vs_skill_plans_open_idx" to table: "vs_skill_plans"
CREATE UNIQUE INDEX "vs_skill_plans_open_idx" ON "vs_skill_plans" ("technician_id", "problem_type_id") WHERE (closed_at IS NULL);
-- set comment to table: "vs_skill_plans"
COMMENT ON TABLE "vs_skill_plans" IS 'Skill improvement plans (KAN-109): target level, training action, due date and next review per technician and problem type. One open plan per skill; closed plans are kept.';
-- enable row-level security for "vs_skill_plans" table
ALTER TABLE "vs_skill_plans" ENABLE ROW LEVEL SECURITY;
