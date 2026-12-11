-- atlas:import vs_deviation_reasons.sql
-- atlas:import vs_job_card_problems.sql
-- atlas:import vs_job_cards.sql
-- atlas:import vs_stages.sql

-- create "vs_job_card_deviations" table
CREATE TABLE "vs_job_card_deviations" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "stage_id" uuid NULL,
  "problem_id" uuid NULL,
  "phase" text NULL,
  "planned_minutes" numeric NOT NULL,
  "actual_minutes" numeric NOT NULL,
  "over_minutes" numeric NULL GENERATED ALWAYS AS (actual_minutes - planned_minutes) STORED,
  "detected_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "reason_id" uuid NULL,
  "note" text NULL,
  "explained_by" uuid NULL,
  "explained_at" timestamptz NULL,
  "planned_amount" numeric(14,2) NULL,
  "actual_amount" numeric(14,2) NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_deviations_subject_key" UNIQUE NULLS NOT DISTINCT ("job_card_id", "kind", "stage_id", "problem_id", "phase"),
  CONSTRAINT "vs_job_card_deviations_explained_by_fkey" FOREIGN KEY ("explained_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_deviations_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_deviations_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_deviations_reason_id_fkey" FOREIGN KEY ("reason_id") REFERENCES "vs_deviation_reasons" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_deviations_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "vs_stages" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_deviations_explained_check" CHECK (((reason_id IS NULL) AND (explained_at IS NULL)) OR ((reason_id IS NOT NULL) AND (explained_at IS NOT NULL) AND (note IS NOT NULL) AND (btrim(note) <> ''::text))),
  CONSTRAINT "vs_job_card_deviations_kind_check" CHECK (((kind = 'stage'::text) AND (stage_id IS NOT NULL) AND (phase IS NULL)) OR ((kind = 'problem'::text) AND (problem_id IS NOT NULL) AND (stage_id IS NULL) AND (phase IS NULL)) OR ((kind = 'phase'::text) AND (phase IS NOT NULL) AND (stage_id IS NULL) AND (problem_id IS NULL)) OR ((kind = 'delivery'::text) AND (stage_id IS NULL) AND (problem_id IS NULL) AND (phase IS NULL)) OR ((kind = 'analysis'::text) AND (problem_id IS NOT NULL) AND (stage_id IS NULL) AND (phase IS NULL)) OR ((kind = 'quote'::text) AND (problem_id IS NOT NULL) AND (stage_id IS NULL) AND (phase IS NULL) AND (planned_amount IS NOT NULL) AND (actual_amount IS NOT NULL)))
);
-- create index "vs_job_card_deviations_detected_idx" to table: "vs_job_card_deviations"
CREATE INDEX "vs_job_card_deviations_detected_idx" ON "vs_job_card_deviations" ("detected_at");
-- create index "vs_job_card_deviations_problem_idx" to table: "vs_job_card_deviations"
CREATE INDEX "vs_job_card_deviations_problem_idx" ON "vs_job_card_deviations" ("problem_id");
-- create index "vs_job_card_deviations_reason_idx" to table: "vs_job_card_deviations"
CREATE INDEX "vs_job_card_deviations_reason_idx" ON "vs_job_card_deviations" ("reason_id");
-- create index "vs_job_card_deviations_stage_idx" to table: "vs_job_card_deviations"
CREATE INDEX "vs_job_card_deviations_stage_idx" ON "vs_job_card_deviations" ("stage_id");
-- set comment to table: "vs_job_card_deviations"
COMMENT ON TABLE "vs_job_card_deviations" IS 'Times a job card went past its plan (stage standard, problem estimate, phase limit, delivery promise). Kept up to date by vs_refresh_job_card_deviations; the reason is given with vs_explain_deviation.';
-- set comment to column: "planned_amount" on table: "vs_job_card_deviations"
COMMENT ON COLUMN "vs_job_card_deviations"."planned_amount" IS 'Kind quote: quoted total incl. GST of the problem (planned/actual minutes are 0).';
-- set comment to column: "actual_amount" on table: "vs_job_card_deviations"
COMMENT ON COLUMN "vs_job_card_deviations"."actual_amount" IS 'Kind quote: actual charges incl. GST of the problem.';
-- enable row-level security for "vs_job_card_deviations" table
ALTER TABLE "vs_job_card_deviations" ENABLE ROW LEVEL SECURITY;
