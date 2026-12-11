-- atlas:import bank_accounts.sql

-- create "bank_reconciliations" table
CREATE TABLE "bank_reconciliations" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "bank_account_id" uuid NULL,
  "statement_date" date NOT NULL,
  "statement_balance" numeric NOT NULL,
  "reconciled_balance" numeric NOT NULL,
  "difference" numeric NULL GENERATED ALWAYS AS (statement_balance - reconciled_balance) STORED,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "bank_reconciliations_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "bank_reconciliations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- enable row-level security for "bank_reconciliations" table
ALTER TABLE "bank_reconciliations" ENABLE ROW LEVEL SECURITY;
