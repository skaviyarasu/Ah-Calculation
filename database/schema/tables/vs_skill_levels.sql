-- atlas:import vs_technicians.sql
-- atlas:import vs_problem_types.sql

-- create "vs_skill_levels" table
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
-- create index "vs_skill_levels_skill_idx" to table: "vs_skill_levels"
CREATE INDEX "vs_skill_levels_skill_idx" ON "vs_skill_levels" ("technician_id", "problem_type_id", "set_at");
-- set comment to table: "vs_skill_levels"
COMMENT ON TABLE "vs_skill_levels" IS 'Skill matrix (KAN-109): each level a supervisor confirmed for a technician on a problem type (0 not trained, 1 learning, 2 with help, 3 alone at standard, 4 can teach). Kept forever; the latest row is the current level.';
-- set comment to column: "suggested_level" on table: "vs_skill_levels"
COMMENT ON COLUMN "vs_skill_levels"."suggested_level" IS 'The level the app suggested from time and quality when this was confirmed (never 4).';
-- enable row-level security for "vs_skill_levels" table
ALTER TABLE "vs_skill_levels" ENABLE ROW LEVEL SECURITY;
