-- atlas:import vs_job_card_problems.sql
-- atlas:import vs_job_cards.sql
-- atlas:import vs_stages.sql
-- atlas:import vs_technicians.sql

-- create "vs_job_card_stage_logs" table
CREATE TABLE "vs_job_card_stage_logs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "stage_id" uuid NOT NULL,
  "problem_id" uuid NULL,
  "technician_id" uuid NULL,
  "started_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "ended_at" timestamptz NULL,
  "minutes" numeric NULL GENERATED ALWAYS AS (round((EXTRACT(epoch FROM (ended_at - started_at)) / (60)::numeric), 1)) STORED,
  "notes" text NULL,
  "entered_by" uuid NOT NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_stage_logs_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_stage_logs_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_stage_logs_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_stage_logs_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "vs_stages" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_stage_logs_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_stage_logs_end_after_start" CHECK ((ended_at IS NULL) OR (ended_at >= started_at))
);
-- create index "vs_job_card_stage_logs_card_idx" to table: "vs_job_card_stage_logs"
CREATE INDEX "vs_job_card_stage_logs_card_idx" ON "vs_job_card_stage_logs" ("job_card_id", "started_at");
-- create index "vs_job_card_stage_logs_one_running_idx" to table: "vs_job_card_stage_logs"
CREATE UNIQUE INDEX "vs_job_card_stage_logs_one_running_idx" ON "vs_job_card_stage_logs" ("technician_id") WHERE ((ended_at IS NULL) AND (technician_id IS NOT NULL));
-- set comment to table: "vs_job_card_stage_logs"
COMMENT ON TABLE "vs_job_card_stage_logs" IS 'Time spent per stage of a job card, with the technician and (optionally) the problem worked on.';
-- enable row-level security for "vs_job_card_stage_logs" table
ALTER TABLE "vs_job_card_stage_logs" ENABLE ROW LEVEL SECURITY;
