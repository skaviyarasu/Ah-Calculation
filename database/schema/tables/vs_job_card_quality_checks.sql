-- atlas:import vs_job_cards.sql
-- atlas:import vs_technicians.sql

-- create "vs_job_card_quality_checks" table
CREATE TABLE "vs_job_card_quality_checks" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "checker_id" uuid NOT NULL,
  "checked_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "passed" boolean NOT NULL,
  "note" text NULL,
  "created_by" uuid NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_quality_checks_checker_id_fkey" FOREIGN KEY ("checker_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_quality_checks_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_quality_checks_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT
);
-- create index "vs_job_card_quality_checks_card_idx" to table: "vs_job_card_quality_checks"
CREATE INDEX "vs_job_card_quality_checks_card_idx" ON "vs_job_card_quality_checks" ("job_card_id", "checked_at");
-- create index "vs_job_card_quality_checks_checker_idx" to table: "vs_job_card_quality_checks"
CREATE INDEX "vs_job_card_quality_checks_checker_idx" ON "vs_job_card_quality_checks" ("checker_id");
-- create index "vs_job_card_quality_checks_created_by_idx" to table: "vs_job_card_quality_checks"
CREATE INDEX "vs_job_card_quality_checks_created_by_idx" ON "vs_job_card_quality_checks" ("created_by");
-- set comment to table: "vs_job_card_quality_checks"
COMMENT ON TABLE "vs_job_card_quality_checks" IS 'Final quality checks of a job card (KAN-101); written only by vs_record_quality_check. The first one decides first-time-right.';
-- enable row-level security for "vs_job_card_quality_checks" table
ALTER TABLE "vs_job_card_quality_checks" ENABLE ROW LEVEL SECURITY;
