-- atlas:import sp_leads.sql
-- atlas:import sp_warranties.sql

-- create "sp_price_lists" table
CREATE TABLE "sp_price_lists" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "lead_id" uuid NOT NULL,
  "made_by" uuid NULL DEFAULT auth.uid(),
  "made_by_name" text NOT NULL,
  "made_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "list_date" date NOT NULL,
  "valid_until" date NOT NULL,
  "sent_how" text NOT NULL,
  "resent_from" uuid NULL,
  "lead_name" text NOT NULL,
  "lead_company" text NULL,
  "lead_phone" text NOT NULL,
  "lead_location" text NULL,
  "lines" jsonb NOT NULL,
  "warranty_id" uuid NULL,
  "warranty_name" text NULL,
  "warranty_months" integer NULL,
  "warranty_terms" text NULL,
  "value_excl_gst" numeric(14,2) NULL,
  "value_with_gst" numeric(14,2) NULL,
  "kwh" numeric(14,5) NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "sp_price_lists_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "sp_leads" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "sp_price_lists_made_by_fkey" FOREIGN KEY ("made_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_price_lists_resent_from_fkey" FOREIGN KEY ("resent_from") REFERENCES "sp_price_lists" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_price_lists_warranty_id_fkey" FOREIGN KEY ("warranty_id") REFERENCES "sp_warranties" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "sp_price_lists_warranty_check" CHECK (((warranty_id IS NULL) OR (warranty_name IS NOT NULL)) AND ((warranty_name IS NULL) OR (length(warranty_name) <= 60)) AND ((warranty_terms IS NULL) OR (length(warranty_terms) <= 600))),
  CONSTRAINT "sp_price_lists_value_check" CHECK (((value_excl_gst IS NULL) = (kwh IS NULL)) AND ((value_excl_gst IS NULL) = (value_with_gst IS NULL)) AND ((value_excl_gst IS NULL) OR ((value_excl_gst >= (0)::numeric) AND (value_with_gst >= value_excl_gst) AND (kwh > (0)::numeric)))),
  CONSTRAINT "sp_price_lists_sent_how_check" CHECK (sent_how = ANY (ARRAY['shared'::text, 'downloaded'::text])),
  CONSTRAINT "sp_price_lists_valid_until_check" CHECK (valid_until >= list_date),
  CONSTRAINT "sp_price_lists_lines_check" CHECK ((jsonb_typeof(lines) = 'array'::text) AND (jsonb_array_length(lines) >= 1))
);
CREATE INDEX "sp_price_lists_lead_id_made_at_idx" ON "sp_price_lists" ("lead_id", "made_at");
CREATE INDEX "sp_price_lists_made_at_idx" ON "sp_price_lists" ("made_at");
CREATE INDEX "sp_price_lists_warranty_id_idx" ON "sp_price_lists" ("warranty_id");
COMMENT ON TABLE "sp_price_lists" IS 'Price lists shared or downloaded for a lead, as sent (lead details, warranty, battery lines with quantities and prices, value before and with GST, kWh), valid until list_date + 7 days; resent_from = an older price list sent again. Lists sent before KAN-233 have no quantities (value null). Add-only (KAN-143, KAN-232, KAN-233).';
-- enable row-level security for "sp_price_lists" table
ALTER TABLE "sp_price_lists" ENABLE ROW LEVEL SECURITY;
