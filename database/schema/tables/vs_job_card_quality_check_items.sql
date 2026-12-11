-- atlas:import vs_job_card_problems.sql
-- atlas:import vs_job_card_quality_checks.sql

-- create "vs_job_card_quality_check_items" table
CREATE TABLE "vs_job_card_quality_check_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "check_id" uuid NOT NULL,
  "problem_id" uuid NOT NULL,
  "fixed" boolean NOT NULL,
  "test_result" text NOT NULL DEFAULT 'not_tested',
  "note" text NULL,
  "passed" boolean NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_quality_check_items_check_id_fkey" FOREIGN KEY ("check_id") REFERENCES "vs_job_card_quality_checks" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_quality_check_items_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_quality_check_items_test_result_check" CHECK (test_result = ANY (ARRAY['passed'::text, 'failed'::text, 'not_tested'::text]))
);
-- create index "vs_job_card_quality_check_items_problem_id_idx" to table: "vs_job_card_quality_check_items"
CREATE INDEX "vs_job_card_quality_check_items_problem_id_idx" ON "vs_job_card_quality_check_items" ("problem_id");
-- create index "vs_job_card_quality_check_items_problem_idx" to table: "vs_job_card_quality_check_items"
CREATE UNIQUE INDEX "vs_job_card_quality_check_items_problem_idx" ON "vs_job_card_quality_check_items" ("check_id", "problem_id");
-- set comment to table: "vs_job_card_quality_check_items"
COMMENT ON TABLE "vs_job_card_quality_check_items" IS 'Per approved problem: confirmed fixed, road/function test result, note; passed = not (recorded fixed but not confirmed) and test not failed.';
-- enable row-level security for "vs_job_card_quality_check_items" table
ALTER TABLE "vs_job_card_quality_check_items" ENABLE ROW LEVEL SECURITY;
