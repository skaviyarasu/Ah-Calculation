-- atlas:import vs_job_cards.sql
-- atlas:import vs_problem_types.sql
-- atlas:import vs_technicians.sql

-- create "vs_job_card_problems" table
CREATE TABLE "vs_job_card_problems" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "description" text NOT NULL,
  "diagnosis" text NULL,
  "technician_id" uuid NULL,
  "status" text NOT NULL DEFAULT 'open',
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "problem_type_id" uuid NULL,
  "source" text NOT NULL DEFAULT 'customer',
  "estimated_hours" numeric NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_problems_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_problems_problem_type_id_fkey" FOREIGN KEY ("problem_type_id") REFERENCES "vs_problem_types" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_problems_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "vs_technicians" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "vs_job_card_problems_estimated_hours_check" CHECK ((estimated_hours IS NULL) OR (estimated_hours > (0)::numeric)),
  CONSTRAINT "vs_job_card_problems_source_check" CHECK (source = ANY (ARRAY['customer'::text, 'inspection'::text])),
  CONSTRAINT "vs_job_card_problems_status_check" CHECK (status = ANY (ARRAY['open'::text, 'fixed'::text, 'not_fixed'::text]))
);
-- create index "vs_job_card_problems_card_idx" to table: "vs_job_card_problems"
CREATE INDEX "vs_job_card_problems_card_idx" ON "vs_job_card_problems" ("job_card_id");
-- enable row-level security for "vs_job_card_problems" table
ALTER TABLE "vs_job_card_problems" ENABLE ROW LEVEL SECURITY;
