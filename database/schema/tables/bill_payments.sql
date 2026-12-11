-- atlas:import bills.sql

-- create "bill_payments" table
CREATE TABLE "bill_payments" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "bill_id" uuid NULL,
  "payment_date" date NOT NULL DEFAULT CURRENT_DATE,
  "payment_method" text NOT NULL,
  "payment_amount" numeric NOT NULL,
  "bank_account_id" uuid NULL,
  "reference_number" text NULL,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "bill_payments_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bills" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bill_payments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "bill_payments_payment_amount_check" CHECK (payment_amount > (0)::numeric),
  CONSTRAINT "bill_payments_payment_method_check" CHECK (payment_method = ANY (ARRAY['cash'::text, 'bank_transfer'::text, 'cheque'::text, 'card'::text, 'online'::text, 'other'::text]))
);
-- create index "idx_bill_payments_bill" to table: "bill_payments"
CREATE INDEX "idx_bill_payments_bill" ON "bill_payments" ("bill_id");
-- enable row-level security for "bill_payments" table
ALTER TABLE "bill_payments" ENABLE ROW LEVEL SECURITY;
