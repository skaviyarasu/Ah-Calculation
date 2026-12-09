-- atlas:import job_cards.sql
-- atlas:import service_technicians.sql

-- create "job_card_problems" table
CREATE TABLE "job_card_problems" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "description" text NOT NULL,
  "diagnosis" text NULL,
  "technician_id" uuid NULL,
  "status" text NOT NULL DEFAULT 'open',
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "job_card_problems_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "job_card_problems_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "service_technicians" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "job_card_problems_status_check" CHECK (status = ANY (ARRAY['open'::text, 'fixed'::text, 'not_fixed'::text]))
);
-- create index "job_card_problems_card_idx" to table: "job_card_problems"
CREATE INDEX "job_card_problems_card_idx" ON "job_card_problems" ("job_card_id");
-- enable row-level security for "job_card_problems" table
ALTER TABLE "job_card_problems" ENABLE ROW LEVEL SECURITY;
