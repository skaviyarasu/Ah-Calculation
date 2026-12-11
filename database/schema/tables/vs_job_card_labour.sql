-- atlas:import vs_job_card_problems.sql
-- atlas:import vs_job_cards.sql

-- create "vs_job_card_labour" table
CREATE TABLE "vs_job_card_labour" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "problem_id" uuid NOT NULL,
  "description" text NOT NULL,
  "hours" numeric NULL,
  "amount" numeric NOT NULL,
  "entered_by" uuid NOT NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_labour_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_labour_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_labour_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_labour_amount_check" CHECK (amount >= (0)::numeric),
  CONSTRAINT "vs_job_card_labour_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric)),
  CONSTRAINT "vs_job_card_labour_hours_check" CHECK ((hours IS NULL) OR (hours >= (0)::numeric))
);
-- create index "vs_job_card_labour_card_idx" to table: "vs_job_card_labour"
CREATE INDEX "vs_job_card_labour_card_idx" ON "vs_job_card_labour" ("job_card_id");
-- enable row-level security for "vs_job_card_labour" table
ALTER TABLE "vs_job_card_labour" ENABLE ROW LEVEL SECURITY;
