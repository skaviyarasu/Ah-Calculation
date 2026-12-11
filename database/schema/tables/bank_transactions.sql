-- atlas:import bank_accounts.sql
-- atlas:import bill_payments.sql
-- atlas:import invoice_payments.sql

-- create "bank_transactions" table
CREATE TABLE "bank_transactions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "bank_account_id" uuid NULL,
  "transaction_date" date NOT NULL DEFAULT CURRENT_DATE,
  "transaction_type" text NOT NULL,
  "amount" numeric NOT NULL,
  "balance_after" numeric NULL,
  "description" text NULL,
  "reference_number" text NULL,
  "category" text NULL,
  "invoice_payment_id" uuid NULL,
  "bill_payment_id" uuid NULL,
  "is_reconciled" boolean NULL DEFAULT false,
  "reconciled_at" timestamptz NULL,
  "reconciled_by" uuid NULL,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "bank_transactions_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bank_transactions_bill_payment_id_fkey" FOREIGN KEY ("bill_payment_id") REFERENCES "bill_payments" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "bank_transactions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "bank_transactions_invoice_payment_id_fkey" FOREIGN KEY ("invoice_payment_id") REFERENCES "invoice_payments" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "bank_transactions_reconciled_by_fkey" FOREIGN KEY ("reconciled_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "bank_transactions_transaction_type_check" CHECK (transaction_type = ANY (ARRAY['deposit'::text, 'withdrawal'::text, 'transfer'::text, 'fee'::text, 'interest'::text, 'other'::text]))
);
-- create index "idx_bank_transactions_account" to table: "bank_transactions"
CREATE INDEX "idx_bank_transactions_account" ON "bank_transactions" ("bank_account_id");
-- create index "idx_bank_transactions_date" to table: "bank_transactions"
CREATE INDEX "idx_bank_transactions_date" ON "bank_transactions" ("transaction_date");
-- create index "idx_bank_transactions_reconciled" to table: "bank_transactions"
CREATE INDEX "idx_bank_transactions_reconciled" ON "bank_transactions" ("is_reconciled");
-- set comment to table: "bank_transactions"
COMMENT ON TABLE "bank_transactions" IS 'Tracks all bank transactions';
-- enable row-level security for "bank_transactions" table
ALTER TABLE "bank_transactions" ENABLE ROW LEVEL SECURITY;
