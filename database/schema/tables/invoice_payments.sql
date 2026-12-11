-- atlas:import invoices.sql

-- create "invoice_payments" table
CREATE TABLE "invoice_payments" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "invoice_id" uuid NULL,
  "payment_date" date NOT NULL DEFAULT CURRENT_DATE,
  "payment_method" text NOT NULL,
  "payment_amount" numeric NOT NULL,
  "bank_account_id" uuid NULL,
  "reference_number" text NULL,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "invoice_payments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "invoice_payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "invoice_payments_payment_amount_check" CHECK (payment_amount > (0)::numeric),
  CONSTRAINT "invoice_payments_payment_method_check" CHECK (payment_method = ANY (ARRAY['cash'::text, 'bank_transfer'::text, 'cheque'::text, 'card'::text, 'online'::text, 'other'::text]))
);
-- create index "idx_invoice_payments_date" to table: "invoice_payments"
CREATE INDEX "idx_invoice_payments_date" ON "invoice_payments" ("payment_date");
-- create index "idx_invoice_payments_invoice" to table: "invoice_payments"
CREATE INDEX "idx_invoice_payments_invoice" ON "invoice_payments" ("invoice_id");
-- enable row-level security for "invoice_payments" table
ALTER TABLE "invoice_payments" ENABLE ROW LEVEL SECURITY;
