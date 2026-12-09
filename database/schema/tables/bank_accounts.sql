-- create "bank_accounts" table
CREATE TABLE "bank_accounts" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "account_name" text NOT NULL,
  "account_number" text NULL,
  "bank_name" text NOT NULL,
  "ifsc_code" text NULL,
  "branch_name" text NULL,
  "account_type" text NOT NULL,
  "opening_balance" numeric NULL DEFAULT 0,
  "current_balance" numeric NULL DEFAULT 0,
  "currency" text NULL DEFAULT 'INR',
  "is_active" boolean NULL DEFAULT true,
  "notes" text NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NULL DEFAULT now(),
  "updated_at" timestamptz NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "bank_accounts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "bank_accounts_account_type_check" CHECK (account_type = ANY (ARRAY['savings'::text, 'current'::text, 'credit_card'::text, 'loan'::text, 'other'::text]))
);
-- set comment to table: "bank_accounts"
COMMENT ON TABLE "bank_accounts" IS 'Stores bank account information';
-- enable row-level security for "bank_accounts" table
ALTER TABLE "bank_accounts" ENABLE ROW LEVEL SECURITY;
