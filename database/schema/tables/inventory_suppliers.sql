-- create "inventory_suppliers" table
CREATE TABLE "inventory_suppliers" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "code" text NULL,
  "contact_name" text NULL,
  "email" text NULL,
  "phone" text NULL,
  "mobile" text NULL,
  "tax_number" text NULL,
  "gstin" text NULL,
  "pan" text NULL,
  "msme_number" text NULL,
  "address" text NULL,
  "city" text NULL,
  "state" text NULL,
  "postal_code" text NULL,
  "country" text NULL DEFAULT 'India',
  "status" text NOT NULL DEFAULT 'active',
  "notes" text NULL,
  "payment_terms" text NULL,
  "credit_limit" numeric NULL,
  "payment_method" text NULL,
  "bank_account_name" text NULL,
  "bank_account_number" text NULL,
  "bank_ifsc" text NULL,
  "bank_branch" text NULL,
  "rating" numeric NULL,
  "last_reviewed_at" timestamptz NULL,
  "created_by" uuid NULL,
  "created_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY ("id"),
  CONSTRAINT "inventory_suppliers_code_key" UNIQUE ("code"),
  CONSTRAINT "inventory_suppliers_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "inventory_suppliers_payment_method_check" CHECK (payment_method = ANY (ARRAY['cash'::text, 'bank_transfer'::text, 'cheque'::text, 'card'::text, 'online'::text, 'other'::text])),
  CONSTRAINT "inventory_suppliers_status_check" CHECK (status = ANY (ARRAY['active'::text, 'inactive'::text, 'archived'::text]))
);
-- create index "inventory_suppliers_name_idx" to table: "inventory_suppliers"
CREATE INDEX "inventory_suppliers_name_idx" ON "inventory_suppliers" ("name");
-- enable row-level security for "inventory_suppliers" table
ALTER TABLE "inventory_suppliers" ENABLE ROW LEVEL SECURITY;
