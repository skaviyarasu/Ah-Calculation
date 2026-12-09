-- atlas:import contacts.sql
-- atlas:import inv_purchase_orders.sql

-- create "bills" table
CREATE TABLE "bills" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "bill_number" text NOT NULL,
  "bill_date" date NOT NULL DEFAULT CURRENT_DATE,
  "due_date" date NULL,
  "vendor_id" uuid NULL,
  "po_id" uuid NULL,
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
  CONSTRAINT "bills_bill_number_key" UNIQUE ("bill_number"),
  CONSTRAINT "bills_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "bills_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "inv_purchase_orders" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "bills_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bills_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'received'::text, 'paid'::text, 'partial'::text, 'overdue'::text, 'cancelled'::text]))
);
-- create index "idx_bills_status" to table: "bills"
CREATE INDEX "idx_bills_status" ON "bills" ("status");
-- create index "idx_bills_vendor" to table: "bills"
CREATE INDEX "idx_bills_vendor" ON "bills" ("vendor_id");
-- set comment to table: "bills"
COMMENT ON TABLE "bills" IS 'Stores vendor bills with payment tracking';
-- enable row-level security for "bills" table
ALTER TABLE "bills" ENABLE ROW LEVEL SECURITY;
