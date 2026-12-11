-- KAN-109: technician skill matrix and improvement plans.
-- Skills are problem types; levels 0-4 (TPS); thresholds for the suggested level live on the service type.

-- Modify "vs_service_types" table
ALTER TABLE "vs_service_types"
  ADD COLUMN "skill_min_jobs" integer NOT NULL DEFAULT 3,
  ADD COLUMN "skill_on_standard_pct" numeric(5,2) NOT NULL DEFAULT 70,
  ADD COLUMN "skill_first_time_pct" numeric(5,2) NOT NULL DEFAULT 90,
  ADD COLUMN "skill_period_days" integer NOT NULL DEFAULT 90,
  ADD CONSTRAINT "vs_service_types_skill_first_time_pct_check" CHECK ((skill_first_time_pct >= (0)::numeric) AND (skill_first_time_pct <= (100)::numeric)),
  ADD CONSTRAINT "vs_service_types_skill_min_jobs_check" CHECK (skill_min_jobs > 0),
  ADD CONSTRAINT "vs_service_types_skill_on_standard_pct_check" CHECK ((skill_on_standard_pct >= (0)::numeric) AND (skill_on_standard_pct <= (100)::numeric)),
  ADD CONSTRAINT "vs_service_types_skill_period_days_check" CHECK (skill_period_days > 0);
COMMENT ON COLUMN "vs_service_types"."skill_min_jobs" IS 'Skill matrix (KAN-109): jobs of a problem type a technician must have finished in the period before level 3 can be suggested; fewer = level 1.';
COMMENT ON COLUMN "vs_service_types"."skill_on_standard_pct" IS 'Skill matrix (KAN-109): % of timed jobs within standard time plus tolerance needed for a suggested level 3.';
COMMENT ON COLUMN "vs_service_types"."skill_first_time_pct" IS 'Skill matrix (KAN-109): % of jobs passing the final quality check the first time needed for a suggested level 3.';
COMMENT ON COLUMN "vs_service_types"."skill_period_days" IS 'Skill matrix (KAN-109): days of work looked at for the suggested level.';

-- Create "vs_skill_levels" table
CREATE TABLE "vs_skill_levels" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "technician_id" uuid NOT NULL,
  "problem_type_id" uuid NOT NULL,
  "level" smallint NOT NULL,
  "suggested_level" smallint NULL,
  "note" text NOT NULL,
  "set_by" uuid NULL DEFAULT auth.uid(),
  "set_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_skill_levels_problem_type_id_fkey" FOREIGN KEY ("problem_type_id") REFERENCES "vs_problem_types" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_skill_levels_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_skill_levels_level_check" CHECK ((level >= 0) AND (level <= 4)),
  CONSTRAINT "vs_skill_levels_note_check" CHECK (btrim(note) <> ''::text),
  CONSTRAINT "vs_skill_levels_suggested_level_check" CHECK ((suggested_level IS NULL) OR ((suggested_level >= 1) AND (suggested_level <= 3)))
);
CREATE INDEX "vs_skill_levels_skill_idx" ON "vs_skill_levels" ("technician_id", "problem_type_id", "set_at");
COMMENT ON TABLE "vs_skill_levels" IS 'Skill matrix (KAN-109): each level a supervisor confirmed for a technician on a problem type (0 not trained, 1 learning, 2 with help, 3 alone at standard, 4 can teach). Kept forever; the latest row is the current level.';
COMMENT ON COLUMN "vs_skill_levels"."suggested_level" IS 'The level the app suggested from time and quality when this was confirmed (never 4).';
ALTER TABLE "vs_skill_levels" ENABLE ROW LEVEL SECURITY;

-- Create "vs_skill_plans" table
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
CREATE UNIQUE INDEX "vs_skill_plans_open_idx" ON "vs_skill_plans" ("technician_id", "problem_type_id") WHERE (closed_at IS NULL);
COMMENT ON TABLE "vs_skill_plans" IS 'Skill improvement plans (KAN-109): target level, training action, due date and next review per technician and problem type. One open plan per skill; closed plans are kept.';
ALTER TABLE "vs_skill_plans" ENABLE ROW LEVEL SECURITY;

-- Policies: everyone in service reads; supervisors (manage_job_cards) confirm levels and keep plans.
-- Levels have no UPDATE or DELETE policy: history is kept forever (NFR-APP-007).
CREATE POLICY "Skill levels readable" ON "vs_skill_levels" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Skill levels confirmed by supervisors" ON "vs_skill_levels" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_job_cards'::text) AND (set_by = auth.uid()));
CREATE POLICY "Skill plans readable" ON "vs_skill_plans" AS PERMISSIVE FOR SELECT TO PUBLIC USING (vehicle_service_can('view_job_cards'::text));
CREATE POLICY "Skill plans added by supervisors" ON "vs_skill_plans" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK (vehicle_service_can('manage_job_cards'::text));
CREATE POLICY "Skill plans updated by supervisors" ON "vs_skill_plans" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (vehicle_service_can('manage_job_cards'::text)) WITH CHECK (vehicle_service_can('manage_job_cards'::text));
