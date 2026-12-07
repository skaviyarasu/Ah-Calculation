-- atlas:import contacts.sql
-- atlas:import invoices.sql

-- create "estimates" table
CREATE TABLE "estimates" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "estimate_number" text NOT NULL,
  "estimate_date" date NOT NULL DEFAULT CURRENT_DATE,
  "valid_until" date NULL,
  "customer_id" uuid NULL,
  "status" text NULL DEFAULT 'draft',
  "subtotal" numeric NULL DEFAULT 0,
  "tax_amount" numeric NULL DEFAULT 0,
  "discount_amount" numeric NULL DEFAULT 0,
  "total_amount" numeric NOT NULL DEFAULT 0,
  "currency" text NULL DEFAULT 'INR',
  "notes" text NULL,
  "terms_and_conditions" text NULL,
  "converted_to_invoice_id" uuid NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "estimates_estimate_number_key" UNIQUE ("estimate_number"),
  CONSTRAINT "estimates_converted_to_invoice_id_fkey" FOREIGN KEY ("converted_to_invoice_id") REFERENCES "invoices" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "estimates_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "estimates_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "estimates_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'sent'::text, 'accepted'::text, 'rejected'::text, 'expired'::text, 'converted'::text]))
);
-- create index "idx_estimates_customer" to table: "estimates"
CREATE INDEX "idx_estimates_customer" ON "estimates" ("customer_id");
-- create index "idx_estimates_date" to table: "estimates"
CREATE INDEX "idx_estimates_date" ON "estimates" ("estimate_date");
-- create index "idx_estimates_number" to table: "estimates"
CREATE INDEX "idx_estimates_number" ON "estimates" ("estimate_number");
-- create index "idx_estimates_status" to table: "estimates"
CREATE INDEX "idx_estimates_status" ON "estimates" ("status");
-- enable row-level security for "estimates" table
ALTER TABLE "estimates" ENABLE ROW LEVEL SECURITY;
