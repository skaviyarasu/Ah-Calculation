-- atlas:import contacts.sql
-- atlas:import sales_transactions.sql

-- create "invoices" table
CREATE TABLE "invoices" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "invoice_number" text NOT NULL,
  "invoice_date" date NOT NULL DEFAULT CURRENT_DATE,
  "due_date" date NULL,
  "customer_id" uuid NULL,
  "sales_transaction_id" uuid NULL,
  "status" text NULL DEFAULT 'draft',
  "subtotal" numeric NULL DEFAULT 0,
  "tax_amount" numeric NULL DEFAULT 0,
  "discount_amount" numeric NULL DEFAULT 0,
  "total_amount" numeric NOT NULL DEFAULT 0,
  "paid_amount" numeric NULL DEFAULT 0,
  "balance_amount" numeric NULL GENERATED ALWAYS AS (total_amount - paid_amount) STORED,
  "currency" text NULL DEFAULT 'INR',
  "notes" text NULL,
  "terms_and_conditions" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "invoices_invoice_number_key" UNIQUE ("invoice_number"),
  CONSTRAINT "invoices_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "invoices_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "invoices_sales_transaction_id_fkey" FOREIGN KEY ("sales_transaction_id") REFERENCES "sales_transactions" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "invoices_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'sent'::text, 'viewed'::text, 'paid'::text, 'partial'::text, 'overdue'::text, 'cancelled'::text]))
);
-- create index "idx_invoices_customer" to table: "invoices"
CREATE INDEX "idx_invoices_customer" ON "invoices" ("customer_id");
-- create index "idx_invoices_date" to table: "invoices"
CREATE INDEX "idx_invoices_date" ON "invoices" ("invoice_date");
-- create index "idx_invoices_number" to table: "invoices"
CREATE INDEX "idx_invoices_number" ON "invoices" ("invoice_number");
-- create index "idx_invoices_status" to table: "invoices"
CREATE INDEX "idx_invoices_status" ON "invoices" ("status");
-- set comment to table: "invoices"
COMMENT ON TABLE "invoices" IS 'Stores sales invoices with payment tracking';
-- enable row-level security for "invoices" table
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;
