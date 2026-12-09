-- create "tax_rates" table
CREATE TABLE "tax_rates" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "tax_name" text NOT NULL,
  "tax_code" text NOT NULL,
  "tax_rate" numeric NOT NULL,
  "tax_type" text NOT NULL,
  "is_compound" boolean NULL DEFAULT false,
  "is_active" boolean NULL DEFAULT true,
  "description" text NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "tax_rates_tax_code_key" UNIQUE ("tax_code"),
  CONSTRAINT "tax_rates_tax_rate_check" CHECK ((tax_rate >= (0)::numeric) AND (tax_rate <= (100)::numeric)),
  CONSTRAINT "tax_rates_tax_type_check" CHECK (tax_type = ANY (ARRAY['gst'::text, 'cgst'::text, 'sgst'::text, 'igst'::text, 'vat'::text, 'cess'::text, 'other'::text]))
);
-- create index "idx_tax_rates_active" to table: "tax_rates"
CREATE INDEX "idx_tax_rates_active" ON "tax_rates" ("is_active");
-- create index "idx_tax_rates_code" to table: "tax_rates"
CREATE INDEX "idx_tax_rates_code" ON "tax_rates" ("tax_code");
-- set comment to table: "tax_rates"
COMMENT ON TABLE "tax_rates" IS 'Stores tax rate configurations (GST, VAT, etc.)';
-- enable row-level security for "tax_rates" table
ALTER TABLE "tax_rates" ENABLE ROW LEVEL SECURITY;
