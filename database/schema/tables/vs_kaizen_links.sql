-- atlas:import vs_andon_calls.sql
-- atlas:import vs_job_card_deviations.sql
-- atlas:import vs_job_card_problems.sql
-- atlas:import vs_kaizens.sql

-- create "vs_kaizen_links" table
CREATE TABLE "vs_kaizen_links" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "kaizen_id" uuid NOT NULL,
  "deviation_id" uuid NULL,
  "andon_call_id" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "problem_id" uuid NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_kaizen_links_andon_call_id_fkey" FOREIGN KEY ("andon_call_id") REFERENCES "vs_andon_calls" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_kaizen_links_deviation_id_fkey" FOREIGN KEY ("deviation_id") REFERENCES "vs_job_card_deviations" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_kaizen_links_kaizen_id_fkey" FOREIGN KEY ("kaizen_id") REFERENCES "vs_kaizens" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_kaizen_links_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_kaizen_links_one_subject" CHECK (num_nonnulls(deviation_id, andon_call_id, problem_id) = 1)
);
-- create index "vs_kaizen_links_andon_call_idx" to table: "vs_kaizen_links"
CREATE INDEX "vs_kaizen_links_andon_call_idx" ON "vs_kaizen_links" ("andon_call_id");
-- create index "vs_kaizen_links_andon_key" to table: "vs_kaizen_links"
CREATE UNIQUE INDEX "vs_kaizen_links_andon_key" ON "vs_kaizen_links" ("kaizen_id", "andon_call_id") WHERE (andon_call_id IS NOT NULL);
-- create index "vs_kaizen_links_deviation_idx" to table: "vs_kaizen_links"
CREATE INDEX "vs_kaizen_links_deviation_idx" ON "vs_kaizen_links" ("deviation_id");
-- create index "vs_kaizen_links_deviation_key" to table: "vs_kaizen_links"
CREATE UNIQUE INDEX "vs_kaizen_links_deviation_key" ON "vs_kaizen_links" ("kaizen_id", "deviation_id") WHERE (deviation_id IS NOT NULL);
-- create index "vs_kaizen_links_problem_idx" to table: "vs_kaizen_links"
CREATE INDEX "vs_kaizen_links_problem_idx" ON "vs_kaizen_links" ("problem_id");
-- create index "vs_kaizen_links_problem_key" to table: "vs_kaizen_links"
CREATE UNIQUE INDEX "vs_kaizen_links_problem_key" ON "vs_kaizen_links" ("kaizen_id", "problem_id") WHERE (problem_id IS NOT NULL);
-- set comment to table: "vs_kaizen_links"
COMMENT ON TABLE "vs_kaizen_links" IS 'Deviations and andon calls a problem-solving record covers.';
-- enable row-level security for "vs_kaizen_links" table
ALTER TABLE "vs_kaizen_links" ENABLE ROW LEVEL SECURITY;
