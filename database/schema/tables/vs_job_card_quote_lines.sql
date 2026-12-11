-- atlas:import vs_job_card_problems.sql
-- atlas:import vs_job_cards.sql

-- create "vs_job_card_quote_lines" table
CREATE TABLE "vs_job_card_quote_lines" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_card_id" uuid NOT NULL,
  "problem_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "description" text NOT NULL,
  "part_no" text NULL,
  "quantity" numeric(10,2) NOT NULL,
  "unit_price" numeric(14,2) NOT NULL DEFAULT 0,
  "gst_pct" numeric(5,2) NOT NULL DEFAULT 18,
  "amount" numeric(14,2) NULL GENERATED ALWAYS AS (round((quantity * unit_price), 2)) STORED,
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_by" uuid NOT NULL DEFAULT auth.uid(),
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "vs_job_card_quote_lines_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "vs_job_card_quote_lines_job_card_id_fkey" FOREIGN KEY ("job_card_id") REFERENCES "vs_job_cards" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_quote_lines_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "vs_job_card_problems" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "vs_job_card_quote_lines_description_check" CHECK (btrim(description) <> ''::text),
  CONSTRAINT "vs_job_card_quote_lines_gst_pct_check" CHECK ((gst_pct >= (0)::numeric) AND (gst_pct <= (100)::numeric)),
  CONSTRAINT "vs_job_card_quote_lines_kind_check" CHECK (kind = ANY (ARRAY['spare'::text, 'labour'::text])),
  CONSTRAINT "vs_job_card_quote_lines_quantity_check" CHECK (quantity > (0)::numeric),
  CONSTRAINT "vs_job_card_quote_lines_unit_price_check" CHECK (unit_price >= (0)::numeric)
);
-- create index "vs_job_card_quote_lines_card_idx" to table: "vs_job_card_quote_lines"
CREATE INDEX "vs_job_card_quote_lines_card_idx" ON "vs_job_card_quote_lines" ("job_card_id");
-- create index "vs_job_card_quote_lines_problem_idx" to table: "vs_job_card_quote_lines"
CREATE INDEX "vs_job_card_quote_lines_problem_idx" ON "vs_job_card_quote_lines" ("problem_id");
-- set comment to table: "vs_job_card_quote_lines"
COMMENT ON TABLE "vs_job_card_quote_lines" IS 'Quotation lines being prepared per problem (spare: quantity x unit price; labour: hours x rate). Issued versions are in vs_job_card_quotations.';
-- enable row-level security for "vs_job_card_quote_lines" table
ALTER TABLE "vs_job_card_quote_lines" ENABLE ROW LEVEL SECURITY;
