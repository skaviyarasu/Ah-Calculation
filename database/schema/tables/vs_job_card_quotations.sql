-- atlas:import vs_job_cards.sql

-- create "vs_job_card_quotations" table
CREATE TABLE "vs_job_card_quotations" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "version" integer NOT NULL,
  "quote_no" text NOT NULL,
  "expected_delivery_at" timestamptz NOT NULL,
  "notes" text NULL,
  "problems" jsonb NOT NULL,
  "lines" jsonb NOT NULL,
  "subtotal" numeric(14,2) NOT NULL,
  "gst_total" numeric(14,2) NOT NULL,
  "total" numeric(14,2) NOT NULL,
  "issued_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "issued_by" uuid NOT NULL DEFAULT auth.uid(),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_quotations_issued_by_fkey" FOREIGN KEY ("issued_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_quotations_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "vs_job_card_quotations_version_check" CHECK (version > 0)
);
-- create index "vs_job_card_quotations_quote_no_key" to table: "vs_job_card_quotations"
CREATE UNIQUE INDEX "vs_job_card_quotations_quote_no_key" ON "vs_job_card_quotations" ("quote_no");
-- create index "vs_job_card_quotations_version_key" to table: "vs_job_card_quotations"
CREATE UNIQUE INDEX "vs_job_card_quotations_version_key" ON "vs_job_card_quotations" ("job_card_id", "version");
-- set comment to table: "vs_job_card_quotations"
COMMENT ON TABLE "vs_job_card_quotations" IS 'Quotation versions given to the customer: a snapshot of the problems, lines and totals at issue time.';
-- enable row-level security for "vs_job_card_quotations" table
ALTER TABLE "vs_job_card_quotations" ENABLE ROW LEVEL SECURITY;
