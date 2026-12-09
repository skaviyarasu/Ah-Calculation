-- atlas:import job_card_problems.sql
-- atlas:import job_cards.sql

-- create "job_card_labour" table
CREATE TABLE "job_card_labour" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "problem_id" uuid NOT NULL,
  "description" text NOT NULL,
  "hours" numeric NULL,
  "amount" numeric NOT NULL,
  "entered_by" uuid NOT NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "job_card_labour_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "job_card_labour_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "job_card_labour_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "job_card_labour_amount_check" CHECK (amount >= (0)::numeric),
  CONSTRAINT "job_card_labour_hours_check" CHECK ((hours IS NULL) OR (hours >= (0)::numeric))
);
-- create index "job_card_labour_card_idx" to table: "job_card_labour"
CREATE INDEX "job_card_labour_card_idx" ON "job_card_labour" ("job_card_id");
-- enable row-level security for "job_card_labour" table
ALTER TABLE "job_card_labour" ENABLE ROW LEVEL SECURITY;
